import "server-only";

// Envío de correos con Resend, con fetch y sin dependencias nuevas.
// POST https://api.resend.com/emails
//
// Variables (en .env.local; ver .env.example):
// - RESEND_API_KEY     : llave de Resend. Solo viaja en el header
//                        Authorization hacia api.resend.com. Nunca se registra.
// - CORREO_REMITENTE   : por ejemplo "Mi Tienda <onboarding@resend.dev>" (el nombre visible debe coincidir con src/config/marca.ts).
// - CORREO_REDIRIGIR_A : SOLO fuera de producción. Manda todos los correos a
//                        esa dirección (el comprador de prueba de Mercado Pago
//                        tiene un correo inventado). Se ignora en producción
//                        real (VERCEL_ENV=production, o NODE_ENV=production
//                        fuera de Vercel); sí funciona en vistas previas.
// Sin RESEND_API_KEY o sin CORREO_REMITENTE no se envía nada.
//
// Responder a: si NEGOCIO.correoContacto (src/config/negocio.ts) ya está lleno
// y es una dirección válida, todos los correos llevan reply_to con ese
// correo, para que las respuestas de los clientes lleguen a un buzón real
// (el remitente puede ser una dirección que nadie lee). Si sigue pendiente,
// no se manda reply_to.
//
// Registros: solo el código HTTP y el id del pedido. Nunca la dirección, el
// contenido ni la respuesta de Resend.

import { NEGOCIO, valor } from "@/config/negocio";
import { registrarError } from "@/lib/registro";

const API = "https://api.resend.com/emails";
// Tiempo máximo de espera a Resend. Si se agota, el envío cuenta como
// fallido: se libera el reclamo y se reintenta en el siguiente aviso o visita.
const LIMITE_MS = 5_000;

// Dirección simple, sin saltos de línea ni espacios (no es una validación
// completa: la base ya validó el correo del pedido).
const DIRECCION = /^[^@\s<>",;]{1,64}@[^@\s<>",;]{1,255}$/;

export function correoConfigurado(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.CORREO_REMITENTE);
}

// A quién se manda de verdad: al comprador, o a CORREO_REDIRIGIR_A fuera de
// producción. null si la dirección no sirve.
export function destinatarioReal(email: string): { para: string; redirigido: boolean } | null {
  const redirigir = process.env.CORREO_REDIRIGIR_A?.trim();
  // Producción real: VERCEL_ENV=production, o NODE_ENV=production fuera de
  // Vercel. En las vistas previas de Vercel (NODE_ENV también es production)
  // SÍ se redirige, para no mandar correos a compradores de prueba.
  const produccionReal =
    process.env.VERCEL_ENV === "production" ||
    (process.env.NODE_ENV === "production" && process.env.VERCEL !== "1");
  if (redirigir && !produccionReal) {
    return DIRECCION.test(redirigir) ? { para: redirigir, redirigido: true } : null;
  }
  return DIRECCION.test(email) ? { para: email, redirigido: false } : null;
}

/** Correo para "Responder a": el de contacto de la tienda, o null si falta. */
export function correoRespuesta(): string | null {
  const correo = valor(NEGOCIO.correoContacto)?.trim();
  return correo && DIRECCION.test(correo) ? correo : null;
}

export type ResultadoEnvio = "enviado" | "error";

export async function enviarCorreo(datos: {
  para: string;
  asunto: string;
  html: string;
  texto: string;
  // Misma llave = Resend no lo manda dos veces (durante 24 horas).
  llaveIdempotencia: string;
  // Solo para el registro de errores.
  pedidoId: string;
}): Promise<ResultadoEnvio> {
  const llave = process.env.RESEND_API_KEY;
  const remitente = process.env.CORREO_REMITENTE;
  if (!llave || !remitente) return "error";
  const responderA = correoRespuesta();

  let respuesta: Response;
  try {
    respuesta = await fetch(API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${llave}`,
        "Content-Type": "application/json",
        "Idempotency-Key": datos.llaveIdempotencia,
      },
      body: JSON.stringify({
        from: remitente,
        to: [datos.para],
        ...(responderA ? { reply_to: [responderA] } : {}),
        subject: datos.asunto,
        html: datos.html,
        text: datos.texto,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(LIMITE_MS),
    });
  } catch (error) {
    registrarError("correo/red", error, { pedido: datos.pedidoId });
    return "error";
  }
  // La respuesta no se usa ni se registra.
  await respuesta.body?.cancel().catch(() => {});
  if (respuesta.ok) return "enviado";
  registrarError("correo/resend", undefined, { http: respuesta.status, pedido: datos.pedidoId });
  return "error";
}
