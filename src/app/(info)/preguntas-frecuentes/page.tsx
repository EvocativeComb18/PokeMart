import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { DatoNegocio, DocumentoLegal } from "@/components/legal";
import { MARCA, textoIndependiente, tituloPagina } from "@/config/marca";
import { datosPendientes, NEGOCIO } from "@/config/negocio";
import { correoConfigurado } from "@/lib/correo/resend";
import { formatoMXN } from "@/lib/dinero";
import { ENVIO_FIJO_CENTAVOS } from "@/lib/envio";
import { MAX_CANTIDAD_POR_PRODUCTO } from "@/lib/carrito/reglas";
import { EXCLUIR_PAGOS_DIFERIDOS, VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";

const incompleta = datosPendientes().length > 0;

export const metadata: Metadata = {
  title: tituloPagina("Preguntas frecuentes"),
  description: "Cómo comprar, pagar, cuánto cuesta el envío, cuándo llega y cómo contactarnos.",
  ...(incompleta ? { robots: { index: false, follow: true } } : {}),
};

// Las respuestas salen del código y de src/config/negocio.ts: si cambia una
// regla (tarifa, minutos de apartado, pagos en efectivo) o un dato de Javi,
// la respuesta cambia sola. Cada pregunta es un <details> (se abre con un
// toque, sin JavaScript, y funciona con teclado y lector de pantalla).
export default function PreguntasPage() {
  return (
    <DocumentoLegal titulo="Preguntas frecuentes" actualizado="17 de diciembre de 2026" borrador={incompleta}>
      <Pregunta titulo="¿Cómo compro?">
        Agrega los productos al carrito, revisa el total y continúa al pago. Escribe tus datos de
        envío y paga en Mercado Pago.
        {correoConfigurado() && " Cuando se confirme el pago te llega un correo."}
      </Pregunta>

      <Pregunta titulo="¿Cómo puedo pagar?">
        En el sitio de Mercado Pago, con los medios que ahí aparezcan (por ejemplo, tarjeta de
        crédito o débito).
        {EXCLUIR_PAGOS_DIFERIDOS &&
          " No aceptamos pagos en efectivo ni en cajero, porque se acreditan después de que vence el apartado."}{" "}
        {MARCA.nombre} nunca ve ni guarda los datos de tu tarjeta.
      </Pregunta>

      <Pregunta titulo="¿Mis piezas quedan apartadas?">
        Sí, durante unos {VIGENCIA_PEDIDO_MINUTOS} minutos desde que continúas al pago. Si no pagas a
        tiempo, el pedido se cancela solo y las piezas vuelven a la tienda. Puedes llevar hasta{" "}
        {MAX_CANTIDAD_POR_PRODUCTO} piezas de cada producto por compra.
      </Pregunta>

      <Pregunta titulo='Mi pago dice "en proceso". ¿Qué hago?'>
        Nada: no vuelvas a pagar. Mercado Pago lo sigue revisando
        {correoConfigurado() ? " y te avisamos por correo." : "; puedes ver el estado en la página de tu pedido."} Tu
        pedido no se prepara hasta que el pago se acredite.
      </Pregunta>

      <Pregunta titulo="¿Puedo cancelar mi pedido?">
        Antes de pagar, sí: desde el carrito, en el mismo navegador donde lo hiciste. Si ya pagaste,
        escríbenos a <DatoNegocio dato={NEGOCIO.correoContacto} />.
      </Pregunta>

      <Pregunta titulo="¿Cuánto cuesta el envío y a dónde envían?">
        {formatoMXN(ENVIO_FIJO_CENTAVOS)} por pedido (si hay envío gratis a partir de cierto monto, el
        carrito te dice cuánto te falta). Enviamos a{" "}
        <DatoNegocio dato={NEGOCIO.cobertura} />. Más detalles en{" "}
        <Link href="/envios-y-devoluciones">Envíos y devoluciones</Link>.
      </Pregunta>

      <Pregunta titulo="¿Cuándo sale mi pedido y con qué paquetería?">
        En <DatoNegocio dato={NEGOCIO.tiempoDespacho} /> después de confirmar el pago, por{" "}
        <DatoNegocio dato={NEGOCIO.paqueterias}>{(p) => p.join(", ")}</DatoNegocio>.
        {correoConfigurado() && " Te mandamos el número de guía por correo."}
      </Pregunta>

      <Pregunta titulo="Mi pedido llegó dañado o no es lo que pedí">
        Repórtalo en máximo{" "}
        <DatoNegocio dato={NEGOCIO.diasParaReportarProblema}>{(d) => `${d} días naturales`}</DatoNegocio>{" "}
        desde que lo recibes. Revisa <Link href="/envios-y-devoluciones">Envíos y devoluciones</Link>.
      </Pregunta>

      <Pregunta titulo="¿Los precios incluyen IVA? ¿Dan factura?">
        <DatoNegocio dato={NEGOCIO.preciosIncluyenIva}>
          {(iva) => (iva ? "Los precios incluyen IVA." : "Los precios no incluyen IVA.")}
        </DatoNegocio>{" "}
        <DatoNegocio dato={NEGOCIO.daFactura}>
          {(f) =>
            f
              ? "Sí damos factura: pídela al correo de contacto con tu número de pedido."
              : "Por ahora no emitimos factura."
          }
        </DatoNegocio>
      </Pregunta>

      <Pregunta titulo={`¿${MARCA.nombre} es una tienda oficial de Pokémon?`}>
        No. {textoIndependiente()}
      </Pregunta>

      <Pregunta titulo="¿Cómo los contacto?">
        Por correo a <DatoNegocio dato={NEGOCIO.correoContacto} />
        <DatoNegocio dato={NEGOCIO.whatsapp}>{(w) => (w ? ` o por WhatsApp al ${w}` : "")}</DatoNegocio>
        . Horario: <DatoNegocio dato={NEGOCIO.horarioAtencion} />.
      </Pregunta>
    </DocumentoLegal>
  );
}

function Pregunta({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <details className="group rounded-[18px] border border-line px-5 open:pb-4">
      {/* Área táctil de al menos 44 px de alto. */}
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-semibold text-text">
        {titulo}
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="leading-relaxed">{children}</div>
    </details>
  );
}
