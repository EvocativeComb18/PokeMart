// Verificación en dos pasos (MFA con TOTP de Supabase Auth) para el panel.
// Núcleo sin Next ni "server-only" para probarlo con dependencias falsas
// (pruebas/admin/prueba-mfa.ts). Lo usan src/lib/admin/guard.ts (decidir el
// acceso) y src/app/cuenta/acciones.ts (escribir el código y registrar un
// dispositivo).
//
// Reglas:
// - Si la cuenta YA tiene un factor verificado, la sesión debe estar en
//   nivel aal2 (se escribió el código después de la contraseña). Si no:
//   "requiere_codigo".
// - Si la cuenta NO tiene factor: en producción (exigirFactor) primero debe
//   registrar uno ("requiere_registro"); fuera de producción se deja pasar.
// - Si no se puede leer el nivel de la sesión: se niega (falla cerrado).
// - Códigos: exactamente 6 dígitos. Hasta 2 dispositivos (el de Javi y uno
//   de respaldo). Agregar un segundo dispositivo exige estar ya en aal2.
// - Mensajes fijos; nunca se muestra ni se registra el error de Supabase,
//   el secreto ni el código.

import { esUuid } from "@/lib/carrito/reglas";

export type NivelAal = { currentLevel: string | null; nextLevel: string | null };
export type DecisionMfa = "ok" | "requiere_codigo" | "requiere_registro" | "error";

export const MAX_DISPOSITIVOS = 2;
const CODIGO = /^\d{6}$/;

export function decidirMfa(aal: NivelAal | null, exigirFactor: boolean): DecisionMfa {
  if (!aal) return "error";
  if (aal.currentLevel === "aal2") return "ok";
  if (aal.nextLevel === "aal2") return "requiere_codigo";
  if (aal.currentLevel === "aal1" && (aal.nextLevel === "aal1" || aal.nextLevel === null)) {
    return exigirFactor ? "requiere_registro" : "ok";
  }
  return "error";
}

/** Código de 6 dígitos (se quitan espacios que algunas apps muestran: "123 456"). */
export function limpiarCodigo(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const limpio = valor.replace(/\s+/g, "");
  return CODIGO.test(limpio) ? limpio : null;
}

export type DependenciasMfa = {
  /** true si hay una sesión válida (getUser con el servidor de Auth). */
  haySesion: () => Promise<boolean>;
  nivel: () => Promise<NivelAal | null>;
  /** Factores TOTP verificados de la cuenta. */
  factoresVerificados: () => Promise<{ id: string }[]>;
  /** Factores TOTP sin verificar (intentos de registro abandonados). */
  factoresSinVerificar: () => Promise<{ id: string }[]>;
  verificar: (factorId: string, codigo: string) => Promise<boolean>;
  registrar: (nombre: string) => Promise<{ id: string; qr: string; secreto: string } | null>;
  quitar: (factorId: string) => Promise<void>;
  /** Límite por IP (cubeta login). null = permitido; texto = mensaje para la persona. */
  limitar: () => Promise<string | null>;
  ahora: () => Date;
};

export const MENSAJES_MFA = {
  sin_sesion: "Tu sesión terminó. Vuelve a iniciar sesión.",
  codigo_formato: "Escribe los 6 dígitos que muestra tu app.",
  codigo_incorrecto: "Código incorrecto o vencido. Escribe el código nuevo que muestra tu app.",
  sin_factor: "Esta cuenta todavía no tiene la verificación en dos pasos. Actívala primero.",
  primero_codigo: "Primero escribe el código de tu dispositivo actual.",
  maximo: `Ya tienes ${MAX_DISPOSITIVOS} dispositivos registrados. Para cambiar uno, pide que lo quiten en Supabase.`,
  datos: "No pudimos leer la solicitud. Recarga la página.",
  error: "No pudimos completar la verificación. Intenta de nuevo en un momento.",
} as const;

// ── Escribir el código después de la contraseña ──────────────────────────
// Se prueba con cada dispositivo verificado (con 2 dispositivos, el código es
// de uno de los dos).
export async function verificarCodigoCon(
  deps: DependenciasMfa,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const limite = await deps.limitar().catch(() => MENSAJES_MFA.error);
  if (limite) return { ok: false, error: limite };
  if (!(await deps.haySesion().catch(() => false))) return { ok: false, error: MENSAJES_MFA.sin_sesion };
  const codigo = limpiarCodigo(formData.get("codigo"));
  if (!codigo) return { ok: false, error: MENSAJES_MFA.codigo_formato };

  const factores = await deps.factoresVerificados().catch(() => null);
  if (factores === null) return { ok: false, error: MENSAJES_MFA.error };
  if (factores.length === 0) return { ok: false, error: MENSAJES_MFA.sin_factor };
  for (const f of factores.slice(0, MAX_DISPOSITIVOS + 1)) {
    if (await deps.verificar(f.id, codigo).catch(() => false)) return { ok: true };
  }
  return { ok: false, error: MENSAJES_MFA.codigo_incorrecto };
}

// ── Registrar un dispositivo: paso 1 (QR) ────────────────────────────────
export type RegistroIniciado = { ok: true; factorId: string; qr: string; secreto: string } | { ok: false; error: string };

export async function iniciarRegistroCon(deps: DependenciasMfa): Promise<RegistroIniciado> {
  const limite = await deps.limitar().catch(() => MENSAJES_MFA.error);
  if (limite) return { ok: false, error: limite };
  if (!(await deps.haySesion().catch(() => false))) return { ok: false, error: MENSAJES_MFA.sin_sesion };

  const [verificados, nivel] = await Promise.all([
    deps.factoresVerificados().catch(() => null),
    deps.nivel().catch(() => null),
  ]);
  if (verificados === null || nivel === null) return { ok: false, error: MENSAJES_MFA.error };
  // Agregar otro dispositivo solo con la sesión ya verificada con el actual.
  if (verificados.length > 0 && nivel.currentLevel !== "aal2") return { ok: false, error: MENSAJES_MFA.primero_codigo };
  if (verificados.length >= MAX_DISPOSITIVOS) return { ok: false, error: MENSAJES_MFA.maximo };

  // Intentos abandonados (QR que nunca se confirmó): se quitan antes.
  const pendientes = await deps.factoresSinVerificar().catch(() => []);
  for (const f of pendientes) await deps.quitar(f.id).catch(() => {});

  const fecha = deps.ahora().toISOString().slice(0, 16).replace("T", " ");
  const nuevo = await deps.registrar(`Dispositivo ${verificados.length + 1} (${fecha} UTC)`).catch(() => null);
  if (!nuevo || !esUuid(nuevo.id.toLowerCase())) return { ok: false, error: MENSAJES_MFA.error };
  return { ok: true, factorId: nuevo.id.toLowerCase(), qr: nuevo.qr, secreto: nuevo.secreto };
}

// ── Registrar un dispositivo: paso 2 (confirmar con el primer código) ────
export async function confirmarRegistroCon(
  deps: DependenciasMfa,
  formData: FormData,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const limite = await deps.limitar().catch(() => MENSAJES_MFA.error);
  if (limite) return { ok: false, error: limite };
  if (!(await deps.haySesion().catch(() => false))) return { ok: false, error: MENSAJES_MFA.sin_sesion };
  const idCrudo = formData.get("factor");
  const factorId = typeof idCrudo === "string" ? idCrudo.toLowerCase() : "";
  if (!esUuid(factorId)) return { ok: false, error: MENSAJES_MFA.datos };
  const codigo = limpiarCodigo(formData.get("codigo"));
  if (!codigo) return { ok: false, error: MENSAJES_MFA.codigo_formato };

  // Solo un factor de ESTA cuenta que siga sin verificar (el del QR).
  const pendientes = await deps.factoresSinVerificar().catch(() => null);
  if (pendientes === null) return { ok: false, error: MENSAJES_MFA.error };
  if (!pendientes.some((f) => f.id.toLowerCase() === factorId)) return { ok: false, error: MENSAJES_MFA.datos };

  return (await deps.verificar(factorId, codigo).catch(() => false))
    ? { ok: true }
    : { ok: false, error: MENSAJES_MFA.codigo_incorrecto };
}
