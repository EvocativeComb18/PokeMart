import { connection } from "next/server";
import { leerCookiePedido } from "@/lib/pedidos/cookie";
import { correoConfigurado } from "@/lib/correo/resend";
import { obtenerPendienteVerificado } from "@/lib/pedidos/verificar-pendiente";
import { registrarError } from "@/lib/registro";
import { AvisoPedidoPendienteCliente, type DatosAviso } from "./pedido-pendiente";

// Aviso del pedido pendiente en /carrito y /checkout. Se arma en el
// SERVIDOR: solo aparece si la cookie de este navegador apunta a un pedido
// pendiente. La situación (pagable, rechazado o en proceso) sale del
// mp_estado guardado (ver comoPendiente); si parece pagable, antes se
// consulta la orden en Mercado Pago (verificar-pendiente.ts). Al navegador solo llegan el uuid
// (que ya estaba en su cookie), el número, los minutos o si hay correo.
// Usar dentro de <Suspense>.
export async function AvisoPedidoPendiente() {
  // Lee la cookie y la hora en cada petición (nunca se prerenderiza).
  await connection();
  const pedidoId = await leerCookiePedido();
  let datos: DatosAviso | null = null;
  if (pedidoId) {
    try {
      // Si parece pagable, se verifica con Mercado Pago (máximo cada 20 s):
      // mp_estado puede estar vacío aunque el pago ya se esté procesando.
      const { pendiente } = await obtenerPendienteVerificado(pedidoId, { forzar: false });
      if (pendiente?.situacion === "pagable") {
        datos = { situacion: "pagable", pedidoId: pendiente.id, numero: pendiente.numero, minutos: pendiente.minutos };
      } else if (pendiente) {
        datos = {
          situacion: pendiente.situacion,
          pedidoId: pendiente.id,
          numero: pendiente.numero,
          conCorreo: correoConfigurado(),
        };
      }
    } catch (error) {
      // Sin aviso: la página sigue funcionando.
      registrarError("pendiente/aviso", error, { pedido: pedidoId });
    }
  }
  // Siempre se pinta el componente (aunque sea sin datos) para que conserve
  // el mensaje de la cancelación cuando el servidor vuelve a pintar.
  return <AvisoPedidoPendienteCliente datos={datos} />;
}
