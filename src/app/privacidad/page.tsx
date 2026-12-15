import type { Metadata } from "next";
import { DocumentoLegal, Pendiente } from "@/components/legal";

export const metadata: Metadata = {
  title: "Aviso de privacidad | PokeMart",
  // Borrador: no debe aparecer en buscadores hasta que sea definitivo.
  robots: { index: false, follow: true },
};

// BORRADOR del Aviso de privacidad integral. Describe lo que la tienda hace
// HOY (ver CLAUDE.md): tabla pedidos, cookie pokemart_pedido, carrito en el
// navegador, Mercado Pago, Resend, Supabase y Vercel. Si el código cambia lo
// que se guarda o con quién se comparte, este texto debe cambiar también.
export default function PrivacidadPage() {
  return (
    <DocumentoLegal titulo="Aviso de privacidad" actualizado="13 de diciembre de 2026 (borrador)">
      <h2>1. Quién es responsable de tus datos</h2>
      <p>
        <Pendiente>nombre completo de la persona o razón social</Pendiente>, que opera la tienda
        en línea PokeMart, con domicilio en <Pendiente>domicilio</Pendiente>, es responsable del
        tratamiento de tus datos personales. Contacto para temas de privacidad:{" "}
        <Pendiente>correo de contacto</Pendiente>.
      </p>
      <p>
        PokeMart es una tienda independiente. No está afiliada, patrocinada ni respaldada por The
        Pokémon Company ni Nintendo, y no comparte tus datos con ellas.
      </p>

      <h2>2. Qué datos guardamos</h2>
      <p>Cuando haces un pedido guardamos:</p>
      <ul>
        <li>
          <strong>Identificación y contacto:</strong> nombre completo, correo electrónico y
          teléfono.
        </li>
        <li>
          <strong>Dirección de envío:</strong> calle y número, colonia, código postal, ciudad,
          estado y referencias.
        </li>
        <li>
          <strong>Datos del pedido:</strong> productos, cantidades, precios, total, estado del
          pedido, la fecha en que aceptaste los términos y los números de operación de Mercado
          Pago.
        </li>
      </ul>
      <p>
        <strong>Datos técnicos:</strong> como cualquier sitio, nuestros servidores (Vercel)
        registran la dirección IP y datos básicos de cada visita (fecha, página y navegador), para
        operar el sitio y protegerlo contra abusos. <Pendiente>plazo de conservación de los
        registros de Vercel</Pendiente>
      </p>
      <p>
        <strong>Límite de intentos:</strong> para evitar abusos (por ejemplo, pedidos falsos que
        apartan productos), guardamos por poco tiempo un identificador cifrado de tu dirección IP
        junto con el número de intentos. No guardamos la IP en claro: con el identificador no se
        puede saber cuál era sin una clave que solo tiene el servidor. Se borra a las 24 horas.
      </p>
      <p>
        <strong>No guardamos datos de tarjetas ni de cuentas bancarias:</strong> el pago se hace
        en el sitio de Mercado Pago. No pedimos datos personales sensibles.
      </p>

      <h2>3. Para qué los usamos</h2>
      <p>Finalidades necesarias para venderte:</p>
      <ul>
        <li>Crear tu pedido y apartar tus piezas.</li>
        <li>Cobrar tu pedido a través de Mercado Pago y confirmar el pago.</li>
        <li>Enviarte el correo de confirmación de pago.</li>
        <li>Enviar tu pedido a tu dirección y contactarte si hay algún problema con él.</li>
        <li>Atender aclaraciones, devoluciones y reembolsos.</li>
        <li>Cumplir obligaciones legales, fiscales y contables.</li>
        <li>Mantener el sitio seguro y evitar abusos (por ejemplo, pedidos falsos).</li>
      </ul>
      <p>
        No usamos tus datos para publicidad ni los vendemos. <Pendiente>si en el futuro se
        quieren usar para promociones, agregar aquí esas finalidades secundarias y cómo
        negarse</Pendiente>
      </p>

      <h2>4. Con quién los compartimos</h2>
      <p>
        Solo con los proveedores que necesitamos para operar la tienda, y solo lo necesario:
      </p>
      <ul>
        <li>
          <strong>Mercado Pago</strong>, para procesar tu pago: tu correo electrónico, el total y
          la lista de productos de tu pedido. Mercado Pago trata los datos de tu pago conforme a su
          propio aviso de privacidad.
        </li>
        <li>
          <strong>Resend</strong>, para enviarte el correo de confirmación de pago: tu correo
          electrónico y el contenido del correo (número de pedido, productos y total). No incluye
          tu nombre, teléfono ni dirección.
        </li>
        <li>
          <strong>Supabase</strong> (base de datos) y <strong>Vercel</strong> (servidores del
          sitio), como infraestructura: guardan y procesan los datos por cuenta nuestra.
        </li>
        <li>
          La paquetería que entrega tu pedido: tu nombre, teléfono y dirección.{" "}
          <Pendiente>nombre de la paquetería</Pendiente>
        </li>
        <li>Autoridades, cuando la ley lo exija.</li>
      </ul>
      <p>
        Algunos de estos proveedores guardan los datos en servidores fuera de México (por ejemplo,
        en Estados Unidos). <Pendiente>confirmar la región del proyecto de producción de Supabase
        y de Vercel, y revisar con una persona abogada si estas transferencias requieren tu
        consentimiento expreso</Pendiente>
      </p>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <ul>
        <li>
          <strong>Pedidos pagados:</strong> mientras sean necesarios para entregarlos y atender
          aclaraciones, y después durante el plazo que exijan las obligaciones fiscales y
          contables. <Pendiente>plazo exacto, a confirmar con una persona contadora</Pendiente>
        </li>
        <li>
          <strong>Pedidos no pagados o cancelados:</strong> <Pendiente>plazo de conservación y
          cómo se borran</Pendiente>
        </li>
      </ul>

      <h2>6. Cookies y almacenamiento en tu navegador</h2>
      <ul>
        <li>
          <strong>Carrito:</strong> se guarda en tu navegador (almacenamiento local) con los
          productos y cantidades. Al abrir el carrito o el pago, solo esos productos y cantidades
          se envían a la tienda para calcular los precios.
        </li>
        <li>
          <strong>Cookie &quot;pokemart_pedido&quot;:</strong> guarda solo el número interno de tu
          último pedido durante 1 hora, para mostrarte el aviso de &quot;pedido sin pagar&quot; y
          dejarte completarlo o cancelarlo. No sirve para rastrearte ni para publicidad.
        </li>
        <li>
          <strong>Cookies de sesión del panel de administración:</strong> solo para quienes
          administran la tienda; los clientes no inician sesión.
        </li>
        <li>No usamos cookies de publicidad ni de analítica de terceros.</li>
      </ul>

      <h2>7. Tus derechos (ARCO)</h2>
      <p>
        Puedes pedir en cualquier momento <strong>acceder</strong> a tus datos,{" "}
        <strong>rectificarlos</strong> si están mal, <strong>cancelarlos</strong> (que los
        borremos o los dejemos anónimos cuando ya no tengamos obligación de conservarlos) u{" "}
        <strong>oponerte</strong> a
        algún uso. También puedes revocar tu consentimiento o pedir que limitemos el uso de tus
        datos.
      </p>
      <p>Para hacerlo, escríbenos a <Pendiente>correo de contacto</Pendiente> con:</p>
      <ul>
        <li>tu nombre y un medio para responderte;</li>
        <li>un documento que acredite tu identidad (o la de tu representante);</li>
        <li>qué derecho quieres ejercer y sobre qué datos;</li>
        <li>tu número de pedido, si lo tienes.</li>
      </ul>
      <p>
        Te responderemos en un plazo de <Pendiente>plazo de respuesta conforme a la ley, a
        confirmar con una persona abogada</Pendiente>. Si consideras que no atendimos tu
        solicitud, puedes acudir a la autoridad de protección de datos personales competente.
      </p>

      <h2>8. Cambios a este aviso</h2>
      <p>
        Si cambiamos este aviso, publicaremos la nueva versión en esta página con su fecha de
        actualización.
      </p>
    </DocumentoLegal>
  );
}
