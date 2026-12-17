import type { Metadata } from "next";
import Link from "next/link";
import { DatoNegocio, DocumentoLegal } from "@/components/legal";
import { tituloPagina } from "@/config/marca";
import { datosPendientes, NEGOCIO } from "@/config/negocio";
import { correoConfigurado } from "@/lib/correo/resend";
import { formatoMXN } from "@/lib/dinero";
import { ENVIO_FIJO_CENTAVOS } from "@/lib/envio";
import { VIGENCIA_PEDIDO_MINUTOS } from "@/lib/pedidos/reglas";

// Mientras falten datos de Javi, la página no se indexa (igual que los
// borradores legales) y muestra el aviso de borrador.
const incompleta = datosPendientes().length > 0;

export const metadata: Metadata = {
  title: tituloPagina("Envíos y devoluciones"),
  description: "Cuánto cuesta el envío, cuándo sale tu pedido, por qué paquetería y cómo reportar un problema.",
  ...(incompleta ? { robots: { index: false, follow: true } } : {}),
};

// Todo sale de src/config/negocio.ts (datos de Javi), src/lib/envio.ts
// (tarifa) y src/lib/pedidos/reglas.ts (apartado): si cambian, esta página
// cambia sola.
export default function EnviosPage() {
  return (
    <DocumentoLegal titulo="Envíos y devoluciones" actualizado="17 de diciembre de 2026" borrador={incompleta}>
      <h2>Costo del envío</h2>
      <p>
        El envío cuesta <strong>{formatoMXN(ENVIO_FIJO_CENTAVOS)}</strong> por pedido, sin importar
        cuántas piezas lleve. Lo ves antes de pagar, en el carrito y en el pago.
      </p>

      <h2>A dónde enviamos</h2>
      <p>
        Solo dentro de México: <DatoNegocio dato={NEGOCIO.cobertura} />.
      </p>

      <h2>Cuándo sale tu pedido</h2>
      <ul>
        <li>
          Al continuar al pago apartamos tus piezas unos {VIGENCIA_PEDIDO_MINUTOS} minutos. Tu pedido
          se confirma cuando Mercado Pago nos confirma el pago.
        </li>
        <li>
          Lo despachamos en <DatoNegocio dato={NEGOCIO.tiempoDespacho} /> después de confirmar el
          pago.
        </li>
        <li>
          Paquetería:{" "}
          <DatoNegocio dato={NEGOCIO.paqueterias}>{(p) => p.join(", ")}</DatoNegocio>.
        </li>
        {correoConfigurado() && (
          <li>
            Cuando sale, te mandamos un correo con la paquetería y el número de guía para que lo
            sigas en el sitio de la paquetería.
          </li>
        )}
      </ul>

      <h2>Si hay un problema con tu pedido</h2>
      <p>
        Tienes{" "}
        <strong>
          <DatoNegocio dato={NEGOCIO.diasParaReportarProblema}>{(d) => `${d} días naturales`}</DatoNegocio>
        </strong>{" "}
        desde que recibes tu pedido para reportarlo. Escríbenos a{" "}
        <DatoNegocio dato={NEGOCIO.correoContacto} />
        <DatoNegocio dato={NEGOCIO.whatsapp}>{(w) => (w ? ` o por WhatsApp al ${w}` : "")}</DatoNegocio>{" "}
        con tu número de pedido y fotos del paquete y del producto.
      </p>

      <h2>Devoluciones</h2>
      <p>Aceptamos devoluciones en estos casos:</p>
      <DatoNegocio dato={NEGOCIO.casosDevolucion}>
        {(casos) => (
          <ul>
            {casos.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}
      </DatoNegocio>
      <p>
        <DatoNegocio dato={NEGOCIO.condicionesDevolucion} />
      </p>
      <p>
        Los reembolsos se hacen por el mismo medio de pago, a través de Mercado Pago. Lo que no
        aparezca aquí se rige por los <Link href="/terminos">Términos y condiciones</Link>.
      </p>
    </DocumentoLegal>
  );
}
