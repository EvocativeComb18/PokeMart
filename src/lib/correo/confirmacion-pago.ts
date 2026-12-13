import "server-only";

// Correo de confirmación de pago.
//
// Cuándo: después de confirmar_pago con "pagado", "pagado_tras_vencer" o
// "ya_pagado" (así se reintenta si un envío anterior falló). Lo llama
// procesarOrden, que usan el webhook, la página de resultado y la espera.
//
// Cómo se evita mandarlo dos veces:
// 1. reclamar_correo_pago: solo UN servidor lo toma (atómico en la base).
// 2. Se envía con Idempotency-Key "pedido-pago-<id>" (Resend no repite).
// 3. Salió bien: marcar_correo_pago_enviado. Falló: liberar_correo_pago, y
//    el siguiente aviso o visita lo reintenta.
//
// Nunca lanza errores: un correo que falla no hace fallar el webhook ni la
// página. Sin RESEND_API_KEY / CORREO_REMITENTE no hace nada.
//
// Contenido: número de pedido, productos, envío, total y el enlace a
// /checkout/resultado?pedido=<id>. SIN nombre, teléfono ni dirección.

import { formatoMXN } from "@/lib/dinero";
import { urlDelSitio } from "@/lib/mercadopago/api";
import {
  liberarCorreoPago,
  marcarCorreoPagoEnviado,
  obtenerDatosCorreoPago,
  reclamarCorreoPago,
  type PedidoPublico,
} from "@/lib/pedidos/pedidos";
import { registrarError, registrarInfo } from "@/lib/registro";
import { correoConfigurado, destinatarioReal, enviarCorreo, type ResultadoEnvio } from "./resend";

export type DependenciasCorreo = {
  configurado: () => boolean;
  reclamar: (id: string) => Promise<boolean>;
  marcar: (id: string) => Promise<boolean>;
  liberar: (id: string) => Promise<boolean>;
  datos: typeof obtenerDatosCorreoPago;
  enviar: typeof enviarCorreo;
  destinatario: typeof destinatarioReal;
  sitio: () => string;
};

const reales: DependenciasCorreo = {
  configurado: correoConfigurado,
  reclamar: reclamarCorreoPago,
  marcar: marcarCorreoPagoEnviado,
  liberar: liberarCorreoPago,
  datos: obtenerDatosCorreoPago,
  enviar: enviarCorreo,
  destinatario: destinatarioReal,
  sitio: () => urlDelSitio().origin,
};

function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const AVISO_INDEPENDIENTE =
  "PokeMart es una tienda independiente; no está afiliada ni respaldada por The Pokémon Company ni Nintendo.";

export function armarCorreoPago(pedido: PedidoPublico, sitio: string, prueba: boolean) {
  const enlace = `${sitio}/checkout/resultado?pedido=${pedido.id}`;
  const asunto = `${prueba ? "[PRUEBA] " : ""}PokeMart: recibimos el pago de tu pedido #${pedido.numero}`;

  const lineasTexto = pedido.items.map(
    (i) => `- ${i.nombre} x ${i.cantidad}: ${formatoMXN(i.subtotalCentavos)}`,
  );
  const texto = [
    "¡Gracias por tu compra!",
    "",
    `Recibimos el pago de tu pedido #${pedido.numero}.`,
    "",
    ...lineasTexto,
    `Envío: ${formatoMXN(pedido.envioCentavos)}`,
    `Total: ${formatoMXN(pedido.totalCentavos)}`,
    "",
    "Qué sigue: preparamos tu pedido para enviarlo a la dirección que nos diste.",
    `Puedes ver tu pedido aquí: ${enlace}`,
    "",
    AVISO_INDEPENDIENTE,
  ].join("\n");

  const filas = pedido.items
    .map(
      (i) =>
        `<tr><td style="padding:4px 0">${escapar(i.nombre)} × ${i.cantidad}</td>` +
        `<td style="padding:4px 0;text-align:right">${escapar(formatoMXN(i.subtotalCentavos))}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="es-MX"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1d1d1f;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px">¡Gracias por tu compra!</h1>
<p>Recibimos el pago de tu pedido <strong>#${pedido.numero}</strong>.</p>
<table style="width:100%;border-collapse:collapse;font-size:15px">${filas}
<tr><td style="padding:8px 0 4px;border-top:1px solid #ddd">Envío</td><td style="padding:8px 0 4px;border-top:1px solid #ddd;text-align:right">${escapar(formatoMXN(pedido.envioCentavos))}</td></tr>
<tr><td style="padding:4px 0"><strong>Total</strong></td><td style="padding:4px 0;text-align:right"><strong>${escapar(formatoMXN(pedido.totalCentavos))}</strong></td></tr>
</table>
<p>Qué sigue: preparamos tu pedido para enviarlo a la dirección que nos diste.</p>
<p><a href="${escapar(enlace)}" style="color:#0071e3">Ver mi pedido</a></p>
<p style="font-size:12px;color:#6e6e73">${escapar(AVISO_INDEPENDIENTE)}</p>
</body></html>`;

  return { asunto, html, texto };
}

export async function enviarCorreoPago(
  pedidoId: string,
  deps: DependenciasCorreo = reales,
): Promise<"enviado" | "omitido" | "error"> {
  try {
    if (!deps.configurado()) return "omitido";
    // Ya enviado, sin pagar o tomado por otro servidor: no se hace nada.
    if (!(await deps.reclamar(pedidoId))) return "omitido";

    let resultado: ResultadoEnvio = "error";
    try {
      const datos = await deps.datos(pedidoId);
      const destino = datos ? deps.destinatario(datos.email) : null;
      if (datos && destino) {
        const correo = armarCorreoPago(datos.pedido, deps.sitio(), destino.redirigido);
        resultado = await deps.enviar({
          para: destino.para,
          asunto: correo.asunto,
          html: correo.html,
          texto: correo.texto,
          llaveIdempotencia: `pedido-pago-${pedidoId}`,
          pedidoId,
        });
      } else {
        registrarError("correo/pago/sin_destino", undefined, { pedido: pedidoId });
      }
    } catch (error) {
      registrarError("correo/pago", error, { pedido: pedidoId });
      resultado = "error";
    }

    if (resultado === "enviado") {
      await deps.marcar(pedidoId);
      registrarInfo("correo/pago", { pedido: pedidoId, resultado: "enviado" });
      return "enviado";
    }
    await deps.liberar(pedidoId);
    return "error";
  } catch (error) {
    registrarError("correo/pago", error, { pedido: pedidoId });
    return "error";
  }
}
