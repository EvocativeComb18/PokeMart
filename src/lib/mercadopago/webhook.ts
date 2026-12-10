import "server-only";

// Lógica del webhook de Mercado Pago (la ruta solo la llama).
//
// 1. Verifica la firma x-signature con MERCADOPAGO_WEBHOOK_SECRET.
//    Sin firma válida: 401 y no se hace nada.
// 2. Solo atiende avisos de tipo "payment"; los demás se ignoran con 200.
// 3. No confía en el contenido del aviso: procesarPago CONSULTA el pago en la
//    API de Mercado Pago y confirmar_pago (en la base) revisa estado, moneda
//    y monto. Un aviso repetido no cambia nada dos veces (idempotente).
// 4. Si la API de Mercado Pago o la base fallan: 500, para que Mercado Pago
//    reintente más tarde.
//
// Registros: solo resultado, código de error e ids (pago). Nunca la firma,
// el secreto, el cuerpo del aviso ni datos personales.

import { registrarError, registrarInfo } from "@/lib/registro";
import { verificarFirma } from "./firma";
import { procesarPago } from "./procesar-pago";

export type DependenciasWebhook = {
  secreto: () => string | undefined;
  procesarPago: (pagoId: string) => Promise<unknown>;
};

const reales: DependenciasWebhook = {
  secreto: () => process.env.MERCADOPAGO_WEBHOOK_SECRET,
  procesarPago: (pagoId) => procesarPago(pagoId),
};

// Los avisos son pequeños; algo mucho más grande no es de Mercado Pago.
const MAX_CUERPO = 20_000;

function respuesta(estado: number): Response {
  return new Response(null, { status: estado });
}

export async function manejarAviso(
  request: Request,
  deps: DependenciasWebhook = reales,
): Promise<Response> {
  const largo = Number(request.headers.get("content-length") ?? "0");
  if (largo > MAX_CUERPO) return respuesta(413);

  const url = new URL(request.url);
  // data.id va en la URL; es el que entra en la firma.
  const dataId = url.searchParams.get("data.id");
  let tipo = url.searchParams.get("type");

  const texto = await request.text();
  if (texto.length > MAX_CUERPO) return respuesta(413);
  if (!tipo) {
    try {
      const cuerpo: unknown = JSON.parse(texto);
      const t = (cuerpo as { type?: unknown })?.type;
      tipo = typeof t === "string" ? t : null;
    } catch {
      tipo = null;
    }
  }

  const secreto = deps.secreto();
  if (!secreto) {
    registrarError("webhook/sin_secreto");
    return respuesta(500);
  }

  const firmaValida = verificarFirma({
    xSignature: request.headers.get("x-signature"),
    xRequestId: request.headers.get("x-request-id"),
    dataId,
    secreto,
  });
  if (!firmaValida) {
    registrarInfo("webhook", { resultado: "firma_invalida" });
    return respuesta(401);
  }

  if (tipo !== "payment" || !dataId || !/^\d{1,20}$/.test(dataId)) {
    registrarInfo("webhook", { resultado: "ignorado", tipo: tipo?.slice(0, 40) ?? "ninguno" });
    return respuesta(200);
  }

  try {
    await deps.procesarPago(dataId);
  } catch (error) {
    registrarError("webhook/procesar", error, { pago: dataId });
    return respuesta(500);
  }
  return respuesta(200);
}
