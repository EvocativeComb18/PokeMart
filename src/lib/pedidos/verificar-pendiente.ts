import "server-only";

// Pedido pendiente VERIFICADO con Mercado Pago.
//
// Por qué: mp_estado solo se guarda cuando algo consulta la orden (webhook o
// /checkout/resultado). Si la persona vuelve directo a /carrito después de
// pagar, mp_estado puede seguir vacío aunque Mercado Pago ya esté procesando
// el pago (caso del pedido #1094). Por eso, cuando el pedido PARECE pagable,
// se consulta la orden en ese momento: procesarOrden llama a confirmar_pago,
// que guarda el estado nuevo (processing, failed...) o marca el pedido como
// pagado. Después se vuelve a leer el pedido.
//
// - forzar = true ("Completar pago"): siempre consulta; si Mercado Pago no
//   responde, NO se considera pagable (mejor no mandar a pagar dos veces).
// - forzar = false (aviso de /carrito y /checkout): consulta como máximo cada
//   20 s por pedido en este servidor; si falla, se queda con lo guardado.

import { procesarOrden } from "@/lib/mercadopago/procesar-orden";
import { registrarError } from "@/lib/registro";
import { obtenerPedidoPendiente, type PedidoPendiente } from "./pedidos";

const MIN_ENTRE_CONSULTAS_MS = 20_000;
const ultimaConsulta = new Map<string, number>();

function tocaConsultar(pedidoId: string): boolean {
  const ahora = Date.now();
  const ultima = ultimaConsulta.get(pedidoId);
  if (ultima !== undefined && ahora - ultima < MIN_ENTRE_CONSULTAS_MS) return false;
  if (ultimaConsulta.size > 1000) ultimaConsulta.clear();
  ultimaConsulta.set(pedidoId, ahora);
  return true;
}

export type PendienteVerificado =
  | { verificado: true; pendiente: PedidoPendiente | null }
  // Mercado Pago no respondió: el estado puede estar viejo.
  | { verificado: false; pendiente: PedidoPendiente | null };

export type DependenciasVerificar = {
  obtener: (pedidoId: string) => Promise<PedidoPendiente | null>;
  procesar: (ordenId: string, pedidoId: string) => Promise<unknown>;
};

const reales: DependenciasVerificar = {
  obtener: (id) => obtenerPedidoPendiente(id),
  procesar: (ordenId, pedidoId) => procesarOrden(ordenId, { pedidoEsperado: pedidoId }),
};

export async function obtenerPendienteVerificado(
  pedidoId: string,
  opciones: { forzar: boolean },
  deps: DependenciasVerificar = reales,
): Promise<PendienteVerificado> {
  const pendiente = await deps.obtener(pedidoId);
  if (pendiente?.situacion !== "pagable") return { verificado: true, pendiente };
  if (!opciones.forzar && !tocaConsultar(pedidoId)) return { verificado: true, pendiente };
  try {
    await deps.procesar(pendiente.ordenId, pedidoId);
  } catch (error) {
    registrarError("pendiente/verificar", error, { pedido: pedidoId });
    return { verificado: false, pendiente };
  }
  return { verificado: true, pendiente: await deps.obtener(pedidoId) };
}
