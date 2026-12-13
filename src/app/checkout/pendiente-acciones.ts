"use server";

// Server Actions del pedido pendiente: "Completar pago" y "Cancelar pedido".
//
// ⚠️ Cualquiera puede llamarlas con un POST armado a mano. Por eso:
// - Solo reciben el uuid del pedido (imposible de adivinar).
// - "Completar pago" solo redirige al enlace de pago GUARDADO en la base,
//   revisado otra vez con la regla de Mercado Pago, y solo si el pedido
//   sigue pendiente y no ha vencido.
// - "Cancelar pedido" además exige que el uuid sea el de la cookie de este
//   navegador (la pone el checkout).
// - Respuestas sin datos personales; registros solo con ids y códigos.

import { redirect } from "next/navigation";
import { esUuid } from "@/lib/carrito/reglas";
import { cancelarPedidoCliente, type ResultadoCancelar } from "@/lib/pedidos/cancelar";
import { borrarCookiePedido, leerCookiePedido } from "@/lib/pedidos/cookie";
import { obtenerPedidoPendiente } from "@/lib/pedidos/pedidos";
import { registrarError } from "@/lib/registro";

export type EstadoCompletar = { error?: string };

export async function completarPago(
  _anterior: EstadoCompletar,
  formData: FormData,
): Promise<EstadoCompletar> {
  const valor = formData.get("pedido");
  const pedidoId = typeof valor === "string" ? valor.toLowerCase() : "";
  if (!esUuid(pedidoId)) return { error: "No encontramos ese pedido." };

  let destino: string;
  try {
    const pendiente = await obtenerPedidoPendiente(pedidoId, Date.now());
    if (!pendiente) {
      return {
        error: "Este pedido ya no se puede pagar: se pagó, se canceló o venció. Recarga la página.",
      };
    }
    destino = pendiente.checkoutUrl;
  } catch (error) {
    registrarError("pendiente/completar", error, { pedido: pedidoId });
    return { error: "No pudimos abrir el pago. Intenta de nuevo en un momento." };
  }
  // Fuera del try: redirect() funciona lanzando una señal especial.
  redirect(destino);
}

export type EstadoCancelar = {
  resultado?: ResultadoCancelar | "no_autorizado";
};

export async function cancelarPedido(
  _anterior: EstadoCancelar,
  formData: FormData,
): Promise<EstadoCancelar> {
  const valor = formData.get("pedido");
  const pedidoId = typeof valor === "string" ? valor.toLowerCase() : "";
  const deLaCookie = await leerCookiePedido();
  if (!esUuid(pedidoId) || deLaCookie !== pedidoId) return { resultado: "no_autorizado" };

  let resultado: ResultadoCancelar;
  try {
    resultado = await cancelarPedidoCliente(pedidoId);
  } catch (error) {
    registrarError("pendiente/cancelar", error, { pedido: pedidoId });
    resultado = "reintentar";
  }

  // El pedido ya no está pendiente: el aviso ya no tiene nada que mostrar.
  if (resultado !== "reintentar" && resultado !== "en_proceso") await borrarCookiePedido();
  return { resultado };
}
