import "server-only";

// Límite de peticiones por IP (0010_limite_por_ip.sql). Sin servicios nuevos:
// Postgres cuenta peticiones por (HMAC de la IP, cubeta, ventana de tiempo).
//
// ── De dónde sale la IP ──────────────────────────────────────────────────
// En Vercel (VERCEL=1): la cabecera `x-real-ip`, que pone Vercel con la IP
// del cliente (Vercel también sobrescribe `x-forwarded-for` y no deja pasar
// la que mande el cliente). Respaldo: el primer valor de `x-forwarded-for`.
// En local (next dev, túnel): el primer valor de `x-forwarded-for` o
// "local". OJO: fuera de Vercel esas cabeceras las puede inventar el cliente;
// en local da igual.
//
// ── Privacidad ───────────────────────────────────────────────────────────
// La IP NUNCA se guarda ni se registra en claro: a la base va un HMAC-SHA256
// de la IP con el secreto LIMITE_IP_SECRETO (64 caracteres hexadecimales).
// En IPv6 se usa el bloque /64 (una persona suele tener todo el bloque).
// Los contadores se borran a las 24 h (pg_cron, 0010).
//
// ── Si algo falla ────────────────────────────────────────────────────────
// - Falla la base o la función no existe (por ejemplo, 0010 sin aplicar en
//   desarrollo): se deja pasar y se registra el código (falla ABIERTO)...
// - ...EXCEPTO en producción (VERCEL_ENV=production) en las cubetas marcadas
//   `cerradoEnProduccion` (crear pedido): ahí se rechaza (falla CERRADO).
// - Sin LIMITE_IP_SECRETO: en producción, igual que un fallo; fuera de
//   producción se usa un secreto fijo de desarrollo (y se registra).

import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { registrarAviso, registrarError, registrarInfo } from "@/lib/registro";
import { clienteServicio } from "@/lib/supabase/servicio";

export type Cubeta = "crear_pedido" | "cotizar" | "resultado" | "espera" | "login" | "completar";

// Límites por cubeta (por IP). Generosos: en México muchos celulares
// comparten IP. Ajustables con datos reales.
export const LIMITES: Record<Cubeta, { maximo: number; ventanaSegundos: number; cerradoEnProduccion: boolean }> = {
  // Aparta stock: lo que un bot usaría para vaciar la tienda.
  crear_pedido: { maximo: 5, ventanaSegundos: 600, cerradoEnProduccion: true },
  // Se llama al cambiar cantidades en el carrito; solo lee.
  cotizar: { maximo: 60, ventanaSegundos: 60, cerradoEnProduccion: false },
  // Cada visita a /checkout/resultado consulta a Mercado Pago.
  resultado: { maximo: 30, ventanaSegundos: 60, cerradoEnProduccion: false },
  // Espera automática de la página de resultado (cada 4 s una consulta).
  espera: { maximo: 40, ventanaSegundos: 60, cerradoEnProduccion: false },
  // Inicio de sesión del panel: evita fuerza bruta (Supabase ve la IP de
  // Vercel, no la del atacante).
  login: { maximo: 10, ventanaSegundos: 900, cerradoEnProduccion: true },
  // "Completar pago": cada llamada consulta la orden en Mercado Pago.
  completar: { maximo: 10, ventanaSegundos: 60, cerradoEnProduccion: false },
};

export type ResultadoLimite = { permitido: true } | { permitido: false; reintentarEn: number; motivo: "limite" | "error" };

export type DependenciasLimite = {
  ip: () => Promise<string | null>;
  secreto: () => string | undefined;
  produccion: () => boolean;
  consultar: (clave: string, cubeta: Cubeta, maximo: number, ventana: number) => Promise<{ permitido: boolean; reintentarEn: number }>;
};

const SECRETO_DESARROLLO = "solo-desarrollo-no-usar-en-produccion";
const yaRegistrado = new Set<string>();

async function ipDeCabeceras(): Promise<string | null> {
  const h = await headers();
  const primera = (v: string | null) => v?.split(",")[0]?.trim() || null;
  if (process.env.VERCEL === "1") return h.get("x-real-ip")?.trim() || primera(h.get("x-forwarded-for"));
  return primera(h.get("x-forwarded-for")) ?? "local";
}

const reales: DependenciasLimite = {
  ip: ipDeCabeceras,
  secreto: () => process.env.LIMITE_IP_SECRETO,
  produccion: () => process.env.VERCEL_ENV === "production",
  consultar: async (clave, cubeta, maximo, ventana) => {
    const { data, error } = await clienteServicio().rpc("rate_limit_check", {
      p_clave: clave,
      p_cubeta: cubeta,
      p_maximo: maximo,
      p_ventana_segundos: ventana,
    });
    if (error) throw Object.assign(new Error("rate_limit_check"), { code: error.code });
    const fila = (Array.isArray(data) ? data[0] : data) as { permitido?: unknown; reintentar_en?: unknown } | null;
    if (!fila || typeof fila.permitido !== "boolean") throw new Error("respuesta_inesperada");
    return { permitido: fila.permitido, reintentarEn: Number(fila.reintentar_en) || 0 };
  },
};

// IPv6 -> sus primeros 4 bloques (/64). IPv4 y otros, tal cual (en minúsculas).
export function normalizarIp(ip: string): string {
  const limpia = ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
  if (!limpia.includes(":")) return limpia;
  const [izq, der = ""] = limpia.split("::");
  const a = izq ? izq.split(":") : [];
  const b = der ? der.split(":") : [];
  const ceros = limpia.includes("::") ? Array(Math.max(0, 8 - a.length - b.length)).fill("0") : [];
  const bloques = [...a, ...ceros, ...b].map((x) => x.replace(/^0+(?=.)/, ""));
  return bloques.slice(0, 4).join(":") + "::/64";
}

export function claveIp(ip: string, secreto: string): string {
  return createHmac("sha256", secreto).update(normalizarIp(ip)).digest("hex");
}

// Solo para pruebas: olvida qué avisos ya se registraron.
export function reiniciarAvisosLimite() {
  yaRegistrado.clear();
}

export async function limitar(cubeta: Cubeta, deps: DependenciasLimite = reales): Promise<ResultadoLimite> {
  const regla = LIMITES[cubeta];
  const produccion = deps.produccion();
  const fallar = (codigo: string): ResultadoLimite => {
    if (produccion && regla.cerradoEnProduccion) {
      registrarError("limite_ip/cerrado", { code: codigo }, { cubeta });
      return { permitido: false, reintentarEn: 60, motivo: "error" };
    }
    // Aviso (console.warn, no alerta roja de Next), UNA vez por cubeta en
    // este servidor: sin la 0010 o sin secreto pasaría en cada petición.
    if (!yaRegistrado.has(cubeta)) {
      yaRegistrado.add(cubeta);
      registrarAviso("limite_ip/abierto", { codigo, cubeta });
    }
    return { permitido: true };
  };

  let secreto = deps.secreto();
  if (!secreto) {
    if (produccion) return fallar("sin_secreto");
    secreto = SECRETO_DESARROLLO;
  }

  let ip: string | null;
  try {
    ip = await deps.ip();
  } catch {
    ip = null;
  }
  // Sin IP: todas las peticiones sin IP comparten un contador.
  const clave = claveIp(ip ?? "sin_ip", secreto);

  try {
    const r = await deps.consultar(clave, cubeta, regla.maximo, regla.ventanaSegundos);
    if (r.permitido) return { permitido: true };
    // Registro sin IP ni HMAC completo: solo la cubeta y 8 caracteres del HMAC.
    registrarInfo("limite_ip", { cubeta, clave: clave.slice(0, 8), reintentar_en: r.reintentarEn });
    return { permitido: false, reintentarEn: Math.max(1, r.reintentarEn), motivo: "limite" };
  } catch (error) {
    const codigo = (error as { code?: unknown })?.code;
    return fallar(typeof codigo === "string" && /^[A-Za-z0-9_]{1,20}$/.test(codigo) ? codigo : "error");
  }
}

// Texto claro en español para la persona.
export function mensajeLimite(r: Extract<ResultadoLimite, { permitido: false }>): string {
  if (r.motivo === "error") return "No pudimos procesar tu solicitud en este momento. Intenta de nuevo en un minuto.";
  const minutos = Math.ceil(r.reintentarEn / 60);
  return minutos <= 1
    ? "Demasiados intentos, espera un momento y vuelve a intentar."
    : `Demasiados intentos, espera unos ${minutos} minutos y vuelve a intentar.`;
}
