import "server-only";

// Procesa una orden de Mercado Pago (Checkout Pro vía Orders) a partir de SU
// ID. Lo usan el webhook y la página de resultado, con la misma verificación:
//
// 1. Consulta la orden en la API de Mercado Pago (nunca confía en lo que diga
//    el aviso ni la URL: ni estado, ni monto, ni pedido).
// 2. Localiza el pedido por el external_reference DE LA ORDEN CONSULTADA.
//    Si quien llama esperaba otro pedido, no se confirma nada.
// 3. Traduce el estado de la orden y llama a confirmar_pago, que revisa en la
//    base el monto pagado y la moneda contra el pedido y es idempotente.
// 4. Si el pedido quedó pagado (o ya lo estaba), PROGRAMA el correo de
//    confirmación con after() de Next: se manda después de responder, así
//    el webhook contesta 200 sin esperar a Resend (nunca falla por el correo).

import { esUuid } from "@/lib/carrito/reglas";
import { after } from "next/server";
import { enviarCorreoPago } from "@/lib/correo/confirmacion-pago";
import { enviarCorreoProceso } from "@/lib/correo/pago-en-proceso";
import {
  confirmarPago,
  liberarPedidosVencidos,
  obtenerPedidoPublico,
  type ResultadoPago,
} from "@/lib/pedidos/pedidos";
import { registrarInfo } from "@/lib/registro";
import { ID_MP, obtenerOrden, type OrdenMp } from "./api";

// Estado de la orden tal como lo dio la API (para elegir el texto de la
// página de resultado). null si no se llegó a consultar o no existe.
export type EstadoOrden = Pick<OrdenMp, "status" | "statusDetail">;

export type ResultadoProceso =
  | { estado: "id_invalido" | "orden_no_encontrada"; pedidoId: null; orden: null }
  | { estado: "referencia_invalida" | "no_coincide"; pedidoId: null; orden: EstadoOrden }
  | { estado: ResultadoPago; pedidoId: string; orden: EstadoOrden };

export type DependenciasOrden = {
  obtenerOrden: (id: string) => Promise<OrdenMp | null>;
  confirmarPago: typeof confirmarPago;
  liberarPedidosVencidos: () => Promise<void>;
  // Solo para el diagnóstico: total del pedido en centavos (null si no existe).
  totalPedido: (pedidoId: string) => Promise<number | null>;
  // Programa el correo de confirmación de pago (no lanza errores).
  programarCorreoPago: (pedidoId: string) => Promise<void>;
  // Programa el correo "tu pago está en proceso" (no lanza errores).
  programarCorreoProceso: (pedidoId: string) => Promise<void>;
};

const reales: DependenciasOrden = {
  obtenerOrden,
  confirmarPago,
  liberarPedidosVencidos,
  totalPedido: async (id) => (await obtenerPedidoPublico(id))?.totalCentavos ?? null,
  programarCorreoPago,
  programarCorreoProceso,
};

// "Pago en proceso": una sola vez por pedido (reclamar_correo_proceso decide).
async function programarCorreoProceso(pedidoId: string): Promise<void> {
  try {
    after(() => enviarCorreoProceso(pedidoId));
  } catch {
    await enviarCorreoProceso(pedidoId);
  }
}

// El correo se manda DESPUÉS de responder (webhook, página o Server Action),
// con after(): en Vercel la función sigue viva hasta que termina. Si after()
// no está disponible (fuera de una petición), se manda en el momento.
async function programarCorreoPago(pedidoId: string): Promise<void> {
  try {
    after(() => enviarCorreoPago(pedidoId));
  } catch {
    await enviarCorreoPago(pedidoId);
  }
}

// Resultados con los que la orden SÍ quedó reconocida como pagada.
const RECONOCIDOS = new Set<string>(["pagado", "pagado_tras_vencer", "ya_pagado"]);

// Diagnóstico de una orden NO reconocida como aprobada. Sin datos personales:
// solo ids, status y status_detail de la orden, si trae moneda (y si es MXN),
// si trae un monto pagado legible, si coincide con el total del pedido y el
// resultado. Si leer el total falla, se registra igual sin ese dato.
async function diagnosticar(
  orden: OrdenMp,
  // Etiqueta propia (sin llamar a la base) o respuesta EXACTA de confirmar_pago.
  resultado: { propio: string } | { confirmarPago: string },
  pedidoId: string | null,
  deps: DependenciasOrden,
): Promise<void> {
  let coincide: "si" | "no" | "sin_dato" = "sin_dato";
  if (pedidoId) {
    try {
      const total = await deps.totalPedido(pedidoId);
      if (total !== null) coincide = orden.totalPagadoCentavos === total ? "si" : "no";
    } catch {
      // Sin el total: monto_coincide=sin_dato.
    }
  }
  registrarInfo("pagos/diagnostico", {
    pedido: pedidoId,
    orden: orden.id,
    status: orden.status,
    status_detail: orden.statusDetail,
    con_moneda: orden.moneda ? "si" : "no",
    moneda_mxn: orden.moneda === "MXN" ? "si" : "no",
    con_monto: orden.totalPagadoCentavos !== null ? "si" : "no",
    monto_coincide: coincide,
    ...("propio" in resultado
      ? { resultado: resultado.propio }
      : { confirmar_pago: resultado.confirmarPago }),
  });
}

// Estado de la orden -> estado que entiende confirmar_pago.
// "approved" SOLO con processed + accredited. El monto pagado y la moneda los
// compara la base: si no coinciden (o la moneda no viene), no marca pagado y
// manda el pedido a revisión.
export function estadoParaBase(orden: Pick<OrdenMp, "status" | "statusDetail">): string {
  const { status, statusDetail } = orden;
  if (status === "processed" && statusDetail === "accredited") return "approved";
  if (status === "refunded" || statusDetail === "refunded") return "refunded";
  if (statusDetail === "partially_refunded") return "partially_refunded";
  if (status === "charged_back") return "charged_back";
  // Pago en proceso aunque la orden diga otro status (por ejemplo
  // action_required + in_process): se guarda "in_process" para que el aviso y
  // el correo de "pago en proceso" lo reconozcan.
  if (statusDetail === "in_process") return "in_process";
  // created, action_required, processing, failed, canceled, expired...: no aprobado.
  return status;
}

export async function procesarOrden(
  ordenId: string,
  opciones: { pedidoEsperado?: string | null } = {},
  deps: DependenciasOrden = reales,
): Promise<ResultadoProceso> {
  if (!ID_MP.test(ordenId)) return { estado: "id_invalido", pedidoId: null, orden: null };

  // Lanza si la API falla: el webhook responde 500 y Mercado Pago reintenta.
  const orden = await deps.obtenerOrden(ordenId);
  if (!orden) {
    registrarInfo("pagos", { orden: ordenId, resultado: "orden_no_encontrada" });
    return { estado: "orden_no_encontrada", pedidoId: null, orden: null };
  }
  const estadoOrden: EstadoOrden = { status: orden.status, statusDetail: orden.statusDetail };

  const referencia = orden.externalReference?.toLowerCase() ?? null;
  if (!referencia || !esUuid(referencia)) {
    registrarInfo("pagos", { orden: ordenId, resultado: "referencia_invalida" });
    await diagnosticar(orden, { propio: "referencia_invalida" }, null, deps);
    return { estado: "referencia_invalida", pedidoId: null, orden: estadoOrden };
  }

  // Si quien llama trae un pedido esperado (texto), debe ser el mismo.
  const esperado = opciones.pedidoEsperado;
  if (typeof esperado === "string" && esperado.toLowerCase() !== referencia) {
    registrarInfo("pagos", { orden: ordenId, resultado: "no_coincide" });
    await diagnosticar(orden, { propio: "no_coincide" }, null, deps);
    return { estado: "no_coincide", pedidoId: null, orden: estadoOrden };
  }

  const resultado = await deps.confirmarPago({
    pedidoId: referencia,
    cobroId: orden.id,
    estadoMp: estadoParaBase(orden),
    montoCentavos: orden.totalPagadoCentavos,
    moneda: orden.moneda,
  });
  // confirmar_pago= es el texto EXACTO que devolvió la función de la base
  // (pagado, ya_pagado, no_aprobado...); resultado= solo se usa para las
  // etiquetas propias de este archivo, cuando no se llegó a llamar a la base.
  registrarInfo("pagos", { pedido: referencia, orden: ordenId, confirmar_pago: resultado });
  if (!RECONOCIDOS.has(resultado)) {
    await diagnosticar(orden, { confirmarPago: resultado }, referencia, deps);
    // Pago en proceso (confirmar_pago ya guardó mp_estado): correo una vez.
    if (resultado === "no_aprobado" && (orden.status === "processing" || orden.statusDetail === "in_process")) {
      await deps.programarCorreoProceso(referencia).catch(() => {});
    }
  } else {
    // Pagado: correo de confirmación si aún no se envió (reclamo atómico),
    // después de responder.
    await deps.programarCorreoPago(referencia).catch(() => {});
  }

  // Liberación perezosa de otros pedidos vencidos (si falla, solo se registra).
  await deps.liberarPedidosVencidos();

  return { estado: resultado, pedidoId: referencia, orden: estadoOrden };
}
