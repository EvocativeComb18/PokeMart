"use server";

// Server Actions del pedido pendiente: "Completar pago" y "Cancelar pedido".
//
// ⚠️ Cualquiera puede llamarlas con un POST armado a mano. Por eso:
// - Solo reciben el uuid del pedido (imposible de adivinar).
// - "Completar pago" consulta ANTES la orden en Mercado Pago (guarda su
//   estado) y solo redirige al enlace de pago GUARDADO en la base, revisado
//   otra vez con la regla de Mercado Pago, si la orden sigue pagable, el
//   pedido sigue pendiente y no ha vencido.
// - "Cancelar pedido" además exige que el uuid sea el de la cookie de este
//   navegador (la pone el checkout).
// - Respuestas sin datos personales; registros solo con ids y códigos.

import { redirect } from "next/navigation";
import { esUuid } from "@/lib/carrito/reglas";
import { cancelarPedidoCliente, type ResultadoCancelar } from "@/lib/pedidos/cancelar";
import { borrarCookiePedido, leerCookiePedido } from "@/lib/pedidos/cookie";
import { obtenerPendienteVerificado } from "@/lib/pedidos/verificar-pendiente";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { registrarError, registrarInfo } from "@/lib/registro";

export type EstadoCompletar = { error?: string };

export async function completarPago(
  _anterior: EstadoCompletar,
  formData: FormData,
): Promise<EstadoCompletar> {
  const valor = formData.get("pedido");
  const pedidoId = typeof valor === "string" ? valor.toLowerCase() : "";
  if (!esUuid(pedidoId)) return { error: "No encontramos ese pedido." };

  // Límite por IP (cubeta completar): cada llamada consulta Mercado Pago.
  const limite = await limitar("completar");
  if (!limite.permitido) return { error: mensajeLimite(limite) };

  let destino: string;
  try {
    // Antes de mandar a pagar, se CONSULTA la orden en Mercado Pago (guarda
    // su estado). Si no responde, no se manda a pagar.
    const { verificado, pendiente } = await obtenerPendienteVerificado(pedidoId, { forzar: true });
    if (!verificado) {
      return { error: "No pudimos revisar el estado de tu pago. Intenta de nuevo en un momento; si ya pagaste, no vuelvas a pagar." };
    }
    if (!pendiente || pendiente.situacion !== "pagable") {
      return {
        error:
          pendiente?.situacion === "en_proceso"
            ? "El pago de este pedido está en proceso. No vuelvas a pagar."
            : pendiente?.situacion === "rechazado"
              ? "Ese pago ya no se puede completar. Cancela el pedido y vuelve a intentarlo."
              : "Este pedido ya no se puede pagar: se pagó, se canceló o venció. Recarga la página.",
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

// Cancela el pedido de la cookie de ESTE navegador (el id del formulario
// debe ser el mismo). Mercado Pago primero: si dice que la orden ya está
// cerrada (fallida, cancelada o vencida), cuenta como éxito y se cancela aquí
// (ver src/lib/pedidos/cancelar.ts). Devuelve el stock.
async function ejecutarCancelacion(formData: FormData): Promise<{ pedidoId: string; resultado: ResultadoCancelar | "no_autorizado" }> {
  const valor = formData.get("pedido");
  const pedidoId = typeof valor === "string" ? valor.toLowerCase() : "";
  const deLaCookie = await leerCookiePedido();
  if (!esUuid(pedidoId) || deLaCookie !== pedidoId) return { pedidoId: "", resultado: "no_autorizado" };

  let resultado: ResultadoCancelar;
  try {
    resultado = await cancelarPedidoCliente(pedidoId);
  } catch (error) {
    registrarError("pendiente/cancelar", error, { pedido: pedidoId });
    resultado = "reintentar";
  }

  // El pedido ya no está pendiente: el aviso ya no tiene nada que mostrar.
  if (resultado !== "reintentar" && resultado !== "en_proceso") await borrarCookiePedido();
  return { pedidoId, resultado };
}

export async function cancelarPedido(
  _anterior: EstadoCancelar,
  formData: FormData,
): Promise<EstadoCancelar> {
  const { resultado } = await ejecutarCancelacion(formData);
  return { resultado };
}

// "Cancelar y volver a intentar" (pago rechazado o orden cerrada): cancela y
// manda a /checkout. El carrito vive en el navegador y no se toca, así que
// la persona vuelve con sus productos para hacer un pedido nuevo.
export async function cancelarYReintentar(
  _anterior: EstadoCancelar,
  formData: FormData,
): Promise<EstadoCancelar> {
  const { pedidoId, resultado } = await ejecutarCancelacion(formData);
  // Registro sin datos personales: id del pedido y resultado.
  if (pedidoId) registrarInfo("pendiente/reintentar", { pedido: pedidoId, resultado });
  if (resultado === "cancelado" || resultado === "ya_cancelado") {
    redirect("/checkout?aviso=reintentar");
  }
  return { resultado };
}
