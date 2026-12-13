import type { Metadata } from "next";
import Link from "next/link";
import { DocumentoLegal, Pendiente } from "@/components/legal";
import { formatoMXN } from "@/lib/dinero";
import { ENVIO_FIJO_CENTAVOS } from "@/lib/envio";
import { EXCLUIR_PAGOS_DIFERIDOS, VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";

export const metadata: Metadata = {
  title: "Términos y condiciones | PokeMart",
  // Borrador: no debe aparecer en buscadores hasta que sea definitivo.
  robots: { index: false, follow: true },
};

// BORRADOR. Los datos de la tienda que debe dar Javi están marcados con
// <Pendiente>. La tarifa de envío, los minutos de apartado y los métodos de
// pago salen del código (src/lib/envio.ts y src/lib/pedidos/reglas.ts), así
// que siempre coinciden con lo que hace la tienda.
export default function TerminosPage() {
  return (
    <DocumentoLegal titulo="Términos y condiciones" actualizado="13 de diciembre de 2026 (borrador)">
      <p>
        Estos términos aplican a las compras que hagas en PokeMart (la &quot;tienda&quot;). Al
        marcar la casilla de aceptación en el pago, confirmas que los leíste y los aceptas.
      </p>

      <h2>1. Quién vende</h2>
      <p>
        PokeMart es una tienda en línea de un solo vendedor: <Pendiente>nombre completo de la
        persona o razón social</Pendiente>, con domicilio en <Pendiente>domicilio para recibir
        notificaciones</Pendiente> y RFC <Pendiente>RFC, si aplica</Pendiente>. Contacto:{" "}
        <Pendiente>correo de contacto</Pendiente>.
      </p>

      <h2>2. Tienda independiente</h2>
      <p>
        PokeMart es una tienda independiente. No está afiliada, patrocinada ni respaldada por The
        Pokémon Company, Nintendo, Creatures Inc. ni GAME FREAK inc. Pokémon y los nombres
        relacionados son marcas de sus respectivos dueños y se usan solo para describir los
        productos que vendemos.
      </p>

      <h2>3. Productos</h2>
      <ul>
        <li>
          Vendemos cartas sueltas y productos sellados. En cada carta suelta indicamos su estado de
          conservación e idioma.
        </li>
        <li>
          Fotos: <Pendiente>aclarar si las fotos son de la pieza exacta o de referencia</Pendiente>
        </li>
        <li>
          Las existencias son limitadas. Un producto puede agotarse mientras otra persona lo
          compra.
        </li>
      </ul>

      <h2>4. Precios</h2>
      <p>
        Los precios están en pesos mexicanos (MXN). El total que pagas aparece en Mercado Pago
        antes de que confirmes el pago.{" "}
        <Pendiente>qué pasa si un precio cambia entre que lo ves y pagas (revisar con una persona
        abogada; la ley obliga a respetar el precio anunciado)</Pendiente>{" "}
        <Pendiente>indicar si los precios incluyen IVA y si se emite factura, y cómo
        pedirla</Pendiente>
      </p>

      <h2>5. Cómo se hace un pedido</h2>
      <ul>
        <li>
          Al continuar al pago apartamos tus piezas durante unos {VIGENCIA_PEDIDO_MINUTOS} minutos
          (el pago en Mercado Pago se cierra un par de minutos antes). Si no completas el pago a
          tiempo, el pedido se cancela solo y las piezas se liberan.
        </li>
        <li>
          Antes de pagar puedes cancelar tu pedido desde el carrito, en el mismo navegador donde lo
          hiciste. No se cancela si tu pago ya se está procesando.
        </li>
        <li>
          Cada persona puede tener como máximo 2 pedidos sin pagar con el mismo correo o teléfono.
        </li>
      </ul>

      <h2>6. Pago</h2>
      <ul>
        <li>
          El pago se hace en el sitio de Mercado Pago. PokeMart nunca ve ni guarda los datos de tu
          tarjeta.
        </li>
        {EXCLUIR_PAGOS_DIFERIDOS && (
          <li>
            No aceptamos pagos en efectivo ni en cajero (por ejemplo, en tiendas de conveniencia),
            porque se acreditan después de que vence el apartado.
          </li>
        )}
        <li>
          Tu pedido queda confirmado cuando Mercado Pago nos confirma el pago por el total exacto.
        </li>
        <li>
          Si el pago llega cuando las piezas ya no están disponibles, o hay alguna diferencia en el
          monto, revisamos el caso y te contactamos; si no podemos surtir el pedido, te devolvemos
          el dinero por Mercado Pago.
        </li>
      </ul>

      <h2>7. Envío</h2>
      <ul>
        <li>Enviamos solo dentro de México, a la dirección que escribes en el pago.</li>
        <li>El envío tiene una tarifa fija de {formatoMXN(ENVIO_FIJO_CENTAVOS)} por pedido.</li>
        <li>
          Tiempo de preparación y entrega: <Pendiente>tiempos de envío y paquetería</Pendiente>.
        </li>
        <li>
          Revisa que tu dirección sea correcta: <Pendiente>qué pasa si la dirección está mal o el
          paquete regresa</Pendiente>.
        </li>
      </ul>

      <h2>8. Cambios, devoluciones y reembolsos</h2>
      <p>
        <Pendiente>política de devoluciones: plazo para reportar problemas, en qué casos aplica
        (producto dañado, distinto al descrito, no llegó), estado en que debe regresar el producto,
        quién paga el envío de regreso y cómo y cuándo se reembolsa</Pendiente>
      </p>
      <p>
        Los reembolsos se hacen por el mismo medio de pago, a través de Mercado Pago.
      </p>

      <h2>9. Tus datos</h2>
      <p>
        Cómo usamos tus datos personales se explica en el{" "}
        <Link href="/privacidad">Aviso de privacidad</Link>.
      </p>

      <h2>10. Cambios a estos términos</h2>
      <p>
        Podemos actualizar estos términos. Cada pedido se rige por los términos vigentes cuando lo
        hiciste. La fecha de la última actualización aparece arriba.
      </p>

      <h2>11. Dudas y quejas</h2>
      <p>
        Escríbenos a <Pendiente>correo de contacto</Pendiente>. También puedes acudir a la
        Procuraduría Federal del Consumidor (PROFECO). <Pendiente>ley aplicable y tribunales
        competentes, a revisar con una persona abogada</Pendiente>
      </p>
    </DocumentoLegal>
  );
}
