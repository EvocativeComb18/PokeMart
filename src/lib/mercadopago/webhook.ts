import "server-only";

// Lógica del webhook de Mercado Pago (la ruta solo la llama).
//
// 1. Verifica la firma x-signature con MERCADOPAGO_WEBHOOK_SECRET.
//    Sin firma válida: 401 y no se hace nada.
// 2. Solo atiende avisos de tipo "order" (Checkout Pro vía Orders); los demás
//    se ignoran con 200. No importa la acción (order.processed, reembolsos,
//    contracargos...): siempre se consulta el estado actual de la orden.
// 3. No confía en el contenido del aviso: procesarOrden CONSULTA la orden en
//    la API de Mercado Pago y confirmar_pago (en la base) revisa estado,
//    moneda y monto. Un aviso repetido no cambia nada dos veces (idempotente).
// 4. Si la API de Mercado Pago o la base fallan: 500, para que Mercado Pago
//    reintente más tarde.
// 5. El correo de confirmación de pago NO se espera: procesarOrden lo
//    programa con after() y se manda después de responder 200.
//
// La URL de este webhook se configura en el panel de Mercado Pago (Webhooks,
// evento "Order (Mercado Pago)"); la orden no lleva una URL propia.
//
// Registros: solo resultado, código de error e ids (orden). Nunca la firma,
// el secreto, el cuerpo del aviso ni datos personales.

import { registrarError, registrarInfo } from "@/lib/registro";
import { ID_MP } from "./api";
import { varianteFirma } from "./firma";
import { procesarOrden } from "./procesar-orden";

export type DependenciasWebhook = {
  secreto: () => string | undefined;
  procesarOrden: (ordenId: string) => Promise<unknown>;
};

const reales: DependenciasWebhook = {
  secreto: () => process.env.MERCADOPAGO_WEBHOOK_SECRET,
  procesarOrden: (ordenId) => procesarOrden(ordenId),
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
  // data.id va en la URL (por ejemplo "ORD01..."); es el que entra en la firma.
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

  const variante = varianteFirma({
    xSignature: request.headers.get("x-signature"),
    xRequestId: request.headers.get("x-request-id"),
    dataId,
    secreto,
  });
  if (!variante) {
    registrarInfo("webhook", { resultado: "firma_invalida" });
    return respuesta(401);
  }
  // Solo la variante de data.id que coincidió (PENDIENTE de la prueba real:
  // dejar una sola). Nunca la firma ni la clave.
  registrarInfo("webhook", { firma: variante, orden: dataId && ID_MP.test(dataId) ? dataId : null });

  if (tipo !== "order" || !dataId || !ID_MP.test(dataId)) {
    registrarInfo("webhook", { resultado: "ignorado", tipo: tipo?.slice(0, 40) ?? "ninguno" });
    return respuesta(200);
  }

  try {
    await deps.procesarOrden(dataId);
  } catch (error) {
    registrarError("webhook/procesar", error, { orden: dataId });
    return respuesta(500);
  }
  return respuesta(200);
}
