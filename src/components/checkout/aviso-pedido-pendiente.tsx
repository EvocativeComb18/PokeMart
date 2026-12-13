import { connection } from "next/server";
import { leerCookiePedido } from "@/lib/pedidos/cookie";
import { obtenerPedidoPendiente } from "@/lib/pedidos/pedidos";
import { registrarError } from "@/lib/registro";
import { AvisoPedidoPendienteCliente, type DatosAviso } from "./pedido-pendiente";

// Aviso "Tienes un pedido sin pagar" en /carrito y /checkout. Se arma en el
// SERVIDOR: solo aparece si la cookie de este navegador apunta a un pedido
// pendiente que no ha vencido. Al navegador solo llegan el uuid (que ya
// estaba en su cookie), el número y los minutos. Usar dentro de <Suspense>.
export async function AvisoPedidoPendiente() {
  // Lee la cookie y la hora en cada petición (nunca se prerenderiza).
  await connection();
  const pedidoId = await leerCookiePedido();
  let datos: DatosAviso | null = null;
  if (pedidoId) {
    try {
      const pendiente = await obtenerPedidoPendiente(pedidoId);
      if (pendiente) {
        datos = { pedidoId: pendiente.id, numero: pendiente.numero, minutos: pendiente.minutos };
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
