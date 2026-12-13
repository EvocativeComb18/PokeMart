import "server-only";

// Cancelar un pedido pendiente a pedido del cliente ("Cancelar pedido").
//
// Regla principal: el pedido solo se cancela AQUÍ (y se devuelve el stock)
// cuando estamos seguros de que Mercado Pago ya no lo va a cobrar.
//
// 1. Primero se pide a Mercado Pago cancelar la orden.
//    - 200 (cancelada) o 404 (no existe): se cancela aquí.
//    - 409 (no se pudo cancelar): se CONSULTA la orden y se procesa con
//      confirmar_pago (procesarOrden):
//        · pagada                       -> "ya_pagado" (no se cancela)
//        · cobro a revisión             -> "revision"  (no se cancela)
//        · fallida, cancelada o vencida -> se cancela aquí
//        · en proceso u otro estado     -> "en_proceso" (no se cancela; si
//          se acredita, confirmar_pago lo marcará pagado)
//    - Red, 429, 5xx u otra respuesta: NO se cancela aquí. El pedido sigue
//      pendiente y la persona puede intentar en un momento ("reintentar").
// 2. Si la base falla al cancelar, también "reintentar". En el siguiente
//    intento Mercado Pago responderá 409 (ya cancelada) y se cancelará aquí.
//
// Quien llama (la Server Action) ya revisó que el id sea el de la cookie.
// Registros: solo ids y códigos (los pone cada función de abajo).

import { cancelarOrden, type ResultadoCancelarOrden } from "@/lib/mercadopago/api";
import { procesarOrden, type ResultadoProceso } from "@/lib/mercadopago/procesar-orden";
import { registrarInfo } from "@/lib/registro";
import {
  cancelarPedidoPendiente,
  obtenerPedidoPublico,
  type PedidoPublico,
} from "./pedidos";

export type ResultadoCancelar =
  | "cancelado" // el pedido quedó cancelado y su stock devuelto
  | "ya_cancelado" // ya estaba cancelado (por ejemplo, venció)
  | "ya_pagado" // estaba pagado: no se canceló
  | "revision" // hay un cobro que Javi debe revisar: no se canceló
  | "en_proceso" // el pago se está procesando: no se canceló
  | "no_existe" // el pedido no existe
  | "reintentar"; // no pudimos confirmar nada: sigue pendiente

export type DependenciasCancelar = {
  obtenerPedido: (id: string) => Promise<Pick<PedidoPublico, "estado" | "mpOrdenId" | "requiereRevision"> | null>;
  cancelarOrden: (ordenId: string, pedidoId: string) => Promise<ResultadoCancelarOrden>;
  procesarOrden: (ordenId: string, pedidoId: string) => Promise<ResultadoProceso>;
  cancelarPedidoPendiente: (id: string) => Promise<boolean | null>;
};

const reales: DependenciasCancelar = {
  obtenerPedido: obtenerPedidoPublico,
  cancelarOrden,
  procesarOrden: (ordenId, pedidoId) => procesarOrden(ordenId, { pedidoEsperado: pedidoId }),
  cancelarPedidoPendiente,
};

const PAGADO = new Set<string>(["pagado", "pagado_tras_vencer", "ya_pagado"]);
const A_REVISION = new Set<string>([
  "monto_distinto",
  "pago_duplicado",
  "pagado_sin_stock",
  "pago_revertido",
  "orden_distinta",
]);
// Mercado Pago ya no la va a cobrar.
const ORDEN_TERMINADA_SIN_COBRO = new Set(["failed", "canceled", "expired"]);

// Traduce el estado del pedido (cuando ya no está pendiente).
function segunEstado(
  pedido: Pick<PedidoPublico, "estado" | "requiereRevision"> | null,
): ResultadoCancelar {
  if (!pedido) return "no_existe";
  if (pedido.estado === "pagado" || pedido.estado === "enviado") {
    return pedido.requiereRevision ? "revision" : "ya_pagado";
  }
  if (pedido.estado === "cancelado") return pedido.requiereRevision ? "revision" : "ya_cancelado";
  return "reintentar";
}

export async function cancelarPedidoCliente(
  pedidoId: string,
  deps: DependenciasCancelar = reales,
): Promise<ResultadoCancelar> {
  let pedido;
  try {
    pedido = await deps.obtenerPedido(pedidoId);
  } catch {
    return "reintentar";
  }
  if (!pedido || pedido.estado !== "pendiente_pago") return segunEstado(pedido);

  const cancelarAqui = async (): Promise<ResultadoCancelar> => {
    const ok = await deps.cancelarPedidoPendiente(pedidoId);
    if (ok === null) return "reintentar";
    if (ok) return "cancelado";
    // Ya no estaba pendiente (se pagó o venció mientras tanto).
    try {
      return segunEstado(await deps.obtenerPedido(pedidoId));
    } catch {
      return "reintentar";
    }
  };

  // Sin orden registrada (no debería pasar: la cookie se guarda después).
  if (!pedido.mpOrdenId) return cancelarAqui();
  const ordenId = pedido.mpOrdenId;

  const respuesta = await deps.cancelarOrden(ordenId, pedidoId);
  if (respuesta === "error") return "reintentar";
  if (respuesta === "cancelada" || respuesta === "no_existe") return cancelarAqui();

  // 409: consultar la orden y procesarla con confirmar_pago.
  let proceso: ResultadoProceso;
  try {
    proceso = await deps.procesarOrden(ordenId, pedidoId);
  } catch {
    return "reintentar";
  }
  if (PAGADO.has(proceso.estado)) return "ya_pagado";
  if (A_REVISION.has(proceso.estado)) return "revision";
  if (proceso.estado === "orden_no_encontrada") return cancelarAqui();
  if (proceso.orden && ORDEN_TERMINADA_SIN_COBRO.has(proceso.orden.status)) return cancelarAqui();
  if (proceso.estado === "no_aprobado" || proceso.estado === "pedido_no_existe") {
    // En proceso, pendiente o acción requerida: NO se cancela.
    return proceso.estado === "pedido_no_existe" ? "reintentar" : "en_proceso";
  }
  // referencia_invalida, no_coincide, id_invalido: algo no cuadra. No se toca.
  registrarInfo("pedidos/cancelar_cliente", { pedido: pedidoId, orden: ordenId, resultado: proceso.estado });
  return "reintentar";
}
