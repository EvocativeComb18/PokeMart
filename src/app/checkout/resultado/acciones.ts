"use server";

// Server Action que usa /checkout/resultado mientras espera la confirmación
// de un pedido pendiente (EsperarConfirmacion).
//
// ⚠️ Es un endpoint público (cualquiera puede llamarlo con un POST):
// - Solo recibe el uuid del pedido (imposible de adivinar) y si el navegador
//   PIDE consultar a Mercado Pago. El servidor decide si lo hace.
// - Lee el estado en la BASE (ahí lo deja el webhook). A Mercado Pago solo le
//   pregunta si el pedido sigue pendiente, tiene orden registrada y pasaron al
//   menos 15 segundos desde la última consulta de ese pedido EN ESTE SERVIDOR
//   (memoria del proceso: es un freno, no una garantía). Además hay límite por
//   IP (src/lib/limite-ip.ts, cubeta espera).
// - Devuelve solo el caso y el número del pedido: nada de datos personales.

import { esUuid } from "@/lib/carrito/reglas";
import { casoResultado, type CasoResultado } from "@/lib/mercadopago/caso-resultado";
import { procesarOrden, type ResultadoProceso } from "@/lib/mercadopago/procesar-orden";
import { obtenerPedidoPublico } from "@/lib/pedidos/pedidos";
import { limitar } from "@/lib/limite-ip";
import { registrarError } from "@/lib/registro";

// pendiente: el pedido sigue sin pagar (para ofrecer "Cancelar y volver a
// intentar" solo si todavía tiene sentido).
export type EstadoEspera = { caso: CasoResultado; numero: number | null; pendiente?: boolean };

const MIN_ENTRE_CONSULTAS_MP_MS = 15_000;
const ultimaConsultaMp = new Map<string, number>();

function puedeConsultarMp(pedidoId: string): boolean {
  const ahora = Date.now();
  const ultima = ultimaConsultaMp.get(pedidoId);
  if (ultima !== undefined && ahora - ultima < MIN_ENTRE_CONSULTAS_MP_MS) return false;
  // Que el mapa no crezca sin fin.
  if (ultimaConsultaMp.size > 1000) ultimaConsultaMp.clear();
  ultimaConsultaMp.set(pedidoId, ahora);
  return true;
}

export async function consultarEstadoPago(
  pedidoId: unknown,
  pedirConsultaMp: unknown,
): Promise<EstadoEspera> {
  if (typeof pedidoId !== "string" || !esUuid(pedidoId.toLowerCase())) {
    return { caso: "no_identificado", numero: null };
  }
  const id = pedidoId.toLowerCase();

  // Límite por IP (cubeta espera). Si se pasa, se sigue esperando sin
  // consultar nada.
  const limite = await limitar("espera");
  if (!limite.permitido) return { caso: "confirmando", numero: null };

  try {
    let pedido = await obtenerPedidoPublico(id);
    if (!pedido) return { caso: "no_identificado", numero: null };

    let proceso: ResultadoProceso | null = null;
    if (
      pedirConsultaMp === true &&
      pedido.estado === "pendiente_pago" &&
      pedido.mpOrdenId &&
      puedeConsultarMp(id)
    ) {
      proceso = await procesarOrden(pedido.mpOrdenId, { pedidoEsperado: id });
      // Se vuelve a leer: confirmar_pago pudo cambiarlo.
      pedido = await obtenerPedidoPublico(id);
      if (!pedido) return { caso: "no_identificado", numero: null };
    }
    return {
      caso: casoResultado(pedido, proceso),
      numero: pedido.numero,
      pendiente: pedido.estado === "pendiente_pago",
    };
  } catch (error) {
    // Mercado Pago o la base fallaron: se sigue esperando.
    registrarError("resultado/espera", error, { pedido: id });
    return { caso: "confirmando", numero: null };
  }
}
