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

import { esUuid } from "@/lib/carrito/reglas";
import {
  confirmarPago,
  liberarPedidosVencidos,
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
};

const reales: DependenciasOrden = { obtenerOrden, confirmarPago, liberarPedidosVencidos };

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
    return { estado: "referencia_invalida", pedidoId: null, orden: estadoOrden };
  }

  // Si quien llama trae un pedido esperado (texto), debe ser el mismo.
  const esperado = opciones.pedidoEsperado;
  if (typeof esperado === "string" && esperado.toLowerCase() !== referencia) {
    registrarInfo("pagos", { orden: ordenId, resultado: "no_coincide" });
    return { estado: "no_coincide", pedidoId: null, orden: estadoOrden };
  }

  const resultado = await deps.confirmarPago({
    pedidoId: referencia,
    cobroId: orden.id,
    estadoMp: estadoParaBase(orden),
    montoCentavos: orden.totalPagadoCentavos,
    moneda: orden.moneda,
  });
  registrarInfo("pagos", { pedido: referencia, orden: ordenId, resultado });

  // Liberación perezosa de otros pedidos vencidos (si falla, solo se registra).
  await deps.liberarPedidosVencidos();

  return { estado: resultado, pedidoId: referencia, orden: estadoOrden };
}
