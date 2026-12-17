import "server-only";

// Verificación de la firma de los avisos (webhooks) de Mercado Pago.
//
// Formato confirmado en el SDK oficial de Node (mercadopago/sdk-nodejs,
// src/utils/webhook/index.ts), porque la documentación web no lo detalla:
// - Header:  x-signature: ts=<segundos>,v1=<hmac en hexadecimal>
// - Texto firmado ("manifest"), en este orden y terminando en ";":
//     id:<data.id de la URL>;request-id:<header x-request-id>;ts:<ts>;
//   Si data.id o x-request-id faltan, esa parte se omite.
// - data.id de las órdenes tiene letras ("ORD01..."). Se firma EN MINÚSCULAS:
//   la prueba real con Mercado Pago (reportada por Fernando el 2026-12-17)
//   registró firma=minusculas
//   en TODOS los avisos y ninguno con el id tal cual. Por eso solo se acepta
//   esa variante (antes se aceptaban las dos mientras se confirmaba).
// - Algoritmo: HMAC-SHA256 con la clave secreta de "Webhooks > Configurar
//   notificaciones", resultado en hexadecimal.
//
// Sin tolerancia de tiempo sobre ts: los reintentos de Mercado Pago podrían
// traer el ts original. Repetir un aviso viejo no causa daño, porque solo
// provoca otra consulta a la API y confirmar_pago es idempotente.

import { createHmac, timingSafeEqual } from "node:crypto";

export function leerFirma(header: string | null): { ts: string; v1: string } | null {
  if (!header || header.length > 500) return null;
  let ts: string | null = null;
  let v1: string | null = null;
  for (const parte of header.split(",")) {
    const igual = parte.indexOf("=");
    if (igual === -1) continue;
    const clave = parte.slice(0, igual).trim().toLowerCase();
    const valor = parte.slice(igual + 1).trim();
    if (!valor) continue;
    if (clave === "ts") ts = valor;
    else if (clave === "v1") v1 = valor;
  }
  if (!ts || !/^\d{1,20}$/.test(ts)) return null;
  if (!v1 || !/^[0-9a-f]{64}$/i.test(v1)) return null;
  return { ts, v1: v1.toLowerCase() };
}

export function textoFirmado(dataId: string | null, requestId: string | null, ts: string): string {
  const partes: string[] = [];
  if (dataId) partes.push(`id:${dataId}`);
  if (requestId) partes.push(`request-id:${requestId}`);
  partes.push(`ts:${ts}`);
  return partes.join(";") + ";";
}

type DatosFirma = {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secreto: string;
};

export function verificarFirma(datos: DatosFirma): boolean {
  if (!datos.secreto) return false;
  const firma = leerFirma(datos.xSignature);
  if (!firma) return false;

  // data.id SIEMPRE en minúsculas (confirmado en la prueba real).
  const dataId = datos.dataId?.trim().toLowerCase() || null;
  const requestId = datos.xRequestId?.trim() || null;
  const recibido = Buffer.from(firma.v1, "hex");
  const esperado = createHmac("sha256", datos.secreto)
    .update(textoFirmado(dataId, requestId, firma.ts))
    .digest();
  // Comparación en tiempo constante: tarda lo mismo aunque la firma esté
  // "casi" bien, para no dar pistas a quien intente adivinarla.
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}
