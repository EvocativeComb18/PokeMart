// Decide qué texto muestra /checkout/resultado (sin JSX, para poder probarlo).
//
// Regla: SOLO se dice "No se hizo ningún cargo" cuando Mercado Pago dice que
// la orden falló, se canceló o expiró. Si no estamos seguros, nunca se afirma
// que no se cobró.

import type { PedidoPublico } from "@/lib/pedidos/pedidos";
import type { ResultadoProceso } from "./procesar-orden";

export type CasoResultado =
  | "no_identificado" // no hay pedido que mostrar
  | "pagado" // "¡Gracias!"
  | "revision" // "Recibimos tu pago y lo estamos revisando"
  | "sin_cargo" // Mercado Pago: falló, cancelada o expirada
  | "inactivo" // pedido cancelado (venció) sin un estado de orden concluyente
  | "en_proceso" // Mercado Pago está procesando el pago (processing / in_process)
  | "cancelado_por_tienda" // pedido pagado que la tienda canceló (reembolso por Mercado Pago)
  | "confirmando"; // pendiente o sin poder consultar la orden

// Resultados de confirmar_pago que dejan el pedido para que Javi lo revise.
const RESULTADOS_A_REVISION = new Set<string>([
  "monto_distinto",
  "pagado_sin_stock",
  "pago_duplicado",
  "pago_revertido",
  "orden_distinta",
]);
// Estados de la orden en los que Mercado Pago ya cobró (o cobró y revirtió).
const ORDEN_COBRADA = new Set(["processed", "refunded", "charged_back"]);
// Estados de la orden en los que Mercado Pago NO cobró.
const ORDEN_SIN_CARGO = new Set(["failed", "canceled", "expired"]);
// Pago en proceso (mismos valores que MP_EN_PROCESO en pedidos.ts).
const ORDEN_EN_PROCESO = new Set(["processing", "in_process"]);

export function casoResultado(
  pedido:
    | (Pick<PedidoPublico, "estado" | "requiereRevision"> & { mpEstado?: string | null; pagoConfirmado?: boolean })
    | null,
  proceso: ResultadoProceso | null,
): CasoResultado {
  if (!pedido) return "no_identificado";
  const orden = proceso?.orden ?? null;
  const pagado = pedido.estado === "pagado" || pedido.estado === "enviado";
  const enRevision =
    pedido.requiereRevision || (proceso !== null && RESULTADOS_A_REVISION.has(proceso.estado));

  if (pagado && !enRevision) return "pagado";
  // Cancelado DESPUÉS de que un cobro lo confirmó: lo canceló la tienda
  // (admin_cancelar_pedido_pagado). Va antes de la regla de "cobrado" para no
  // decir "lo estamos revisando" de un pedido ya cancelado.
  if (pedido.estado === "cancelado" && pedido.pagoConfirmado === true) return "cancelado_por_tienda";
  // En revisión, o Mercado Pago ya cobró pero aquí no quedó pagado (dudoso).
  if (enRevision || (orden !== null && ORDEN_COBRADA.has(orden.status))) return "revision";
  if (orden !== null && ORDEN_SIN_CARGO.has(orden.status)) return "sin_cargo";
  if (pedido.estado === "cancelado") return "inactivo";
  // En proceso: lo que dijo Mercado Pago ahora, o el último estado guardado.
  const estadoMp = orden?.status ?? pedido.mpEstado ?? null;
  const enProceso =
    (estadoMp !== null && ORDEN_EN_PROCESO.has(estadoMp)) || orden?.statusDetail === "in_process";
  if (pedido.estado === "pendiente_pago" && enProceso) {
    return "en_proceso";
  }
  return "confirmando";
}
