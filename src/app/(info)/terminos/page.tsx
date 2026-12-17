import type { Metadata } from "next";
import Link from "next/link";
import { DatoNegocio, DocumentoLegal, Pendiente } from "@/components/legal";
import { MARCA, textoIndependienteLegal } from "@/config/marca";
import { NEGOCIO } from "@/config/negocio";
import { formatoMXN } from "@/lib/dinero";
import { ENVIO_FIJO_CENTAVOS } from "@/lib/envio";
import { EXCLUIR_PAGOS_DIFERIDOS, VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Términos y condiciones"),
  // Borrador: no debe aparecer en buscadores hasta que sea definitivo.
  robots: { index: false, follow: true },
};

// BORRADOR. Los datos del negocio salen de src/config/negocio.ts (los que
// falten se ven como [PENDIENTE]); el nombre, de src/config/marca.ts. Los
// avisos Pendiente que quedan escritos aquí son decisiones legales (a revisar con
// una persona abogada). La tarifa de envío, los minutos de apartado y los
// métodos de pago salen del código (src/lib/envio.ts y
// src/lib/pedidos/reglas.ts), así que siempre coinciden con lo que hace la
// tienda.
export default function TerminosPage() {
  return (
    <DocumentoLegal titulo="Términos y condiciones" actualizado="13 de diciembre de 2026 (borrador)">
      <p>
        Estos términos aplican a las compras que hagas en {MARCA.nombre} (la &quot;tienda&quot;). Al
        marcar la casilla de aceptación en el pago, confirmas que los leíste y los aceptas.
      </p>

      <h2>1. Quién vende</h2>
      <p>
        {MARCA.nombre} es una tienda en línea de un solo vendedor:{" "}
        <DatoNegocio dato={NEGOCIO.razonSocial} />, con domicilio en{" "}
        <DatoNegocio dato={NEGOCIO.domicilioContacto} />
        <DatoNegocio dato={NEGOCIO.rfc}>{(rfc) => (rfc ? ` y RFC ${rfc}` : "")}</DatoNegocio>. Contacto:{" "}
        <DatoNegocio dato={NEGOCIO.correoContacto} />.
      </p>

      <h2>2. Tienda independiente</h2>
      <p>
        {textoIndependienteLegal()}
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
        <DatoNegocio dato={NEGOCIO.preciosIncluyenIva}>
          {(iva) => (iva ? "Los precios incluyen IVA." : "Los precios no incluyen IVA.")}
        </DatoNegocio>{" "}
        <DatoNegocio dato={NEGOCIO.daFactura}>
          {(factura) =>
            factura
              ? "Si necesitas factura, pídela al correo de contacto con tu número de pedido."
              : "Por ahora no emitimos factura."
          }
        </DatoNegocio>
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
          El pago se hace en el sitio de Mercado Pago. {MARCA.nombre} nunca ve ni guarda los datos de tu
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
        <li>
          Enviamos solo dentro de México (<DatoNegocio dato={NEGOCIO.cobertura} />), a la dirección
          que escribes en el pago.
        </li>
        <li>El envío tiene una tarifa fija de {formatoMXN(ENVIO_FIJO_CENTAVOS)} por pedido.</li>
        <li>
          Despachamos tu pedido en <DatoNegocio dato={NEGOCIO.tiempoDespacho} /> después de que se
          confirme el pago, por{" "}
          <DatoNegocio dato={NEGOCIO.paqueterias}>{(p) => p.join(", ")}</DatoNegocio>. Más detalles
          en <Link href="/envios-y-devoluciones">Envíos y devoluciones</Link>.
        </li>
        <li>
          Revisa que tu dirección sea correcta: <Pendiente>qué pasa si la dirección está mal o el
          paquete regresa</Pendiente>.
        </li>
      </ul>

      <h2>8. Cambios, devoluciones y reembolsos</h2>
      <p>
        Tienes <DatoNegocio dato={NEGOCIO.diasParaReportarProblema}>{(d) => `${d} días naturales`}</DatoNegocio>{" "}
        desde que recibes tu pedido para reportar un problema. Aceptamos devoluciones en estos casos:{" "}
        <DatoNegocio dato={NEGOCIO.casosDevolucion}>{(c) => c.join("; ")}</DatoNegocio>.{" "}
        <DatoNegocio dato={NEGOCIO.condicionesDevolucion} /> Detalles en{" "}
        <Link href="/envios-y-devoluciones">Envíos y devoluciones</Link>.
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
        Escríbenos a <DatoNegocio dato={NEGOCIO.correoContacto} />. También puedes acudir a la
        Procuraduría Federal del Consumidor (PROFECO). <Pendiente>ley aplicable y tribunales
        competentes, a revisar con una persona abogada</Pendiente>
      </p>
    </DocumentoLegal>
  );
}
