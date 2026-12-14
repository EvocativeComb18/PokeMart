import "server-only";

// Correo "Tu pedido va en camino" (cuando el admin marca el pedido como
// enviado). Mismo mecanismo que el correo de pago:
// 1. reclamar_correo_envio: solo UN servidor lo toma (atómico en la base).
// 2. Se envía con Idempotency-Key "pedido-envio-<id>" (Resend no repite).
// 3. Salió bien: marcar. Falló: liberar (se puede reintentar).
// Nunca lanza errores. Sin RESEND_API_KEY / CORREO_REMITENTE no hace nada.
//
// La paquetería y la guía las escribe una persona: se ESCAPAN en el HTML.
// Contenido: número, paquetería, guía y enlace al pedido. SIN nombre,
// teléfono ni dirección. Registros: solo códigos e id del pedido.

import { urlDelSitio } from "@/lib/mercadopago/api";
import {
  liberarCorreoEnvio,
  marcarCorreoEnvioEnviado,
  obtenerDatosCorreoEnvio,
  reclamarCorreoEnvio,
  type DatosCorreoEnvio,
} from "@/lib/pedidos/pedidos";
import { registrarError, registrarInfo } from "@/lib/registro";
import { escapar } from "./escapar";
import { correoConfigurado, destinatarioReal, enviarCorreo } from "./resend";

export type DependenciasCorreoEnvio = {
  configurado: () => boolean;
  reclamar: (id: string) => Promise<boolean>;
  marcar: (id: string) => Promise<boolean>;
  liberar: (id: string) => Promise<boolean>;
  datos: (id: string) => Promise<DatosCorreoEnvio | null>;
  enviar: typeof enviarCorreo;
  destinatario: typeof destinatarioReal;
  sitio: () => string;
};

const reales: DependenciasCorreoEnvio = {
  configurado: correoConfigurado,
  reclamar: reclamarCorreoEnvio,
  marcar: marcarCorreoEnvioEnviado,
  liberar: liberarCorreoEnvio,
  datos: obtenerDatosCorreoEnvio,
  enviar: enviarCorreo,
  destinatario: destinatarioReal,
  sitio: () => urlDelSitio().origin,
};

const AVISO_INDEPENDIENTE =
  "PokeMart es una tienda independiente; no está afiliada ni respaldada por The Pokémon Company ni Nintendo.";

export function armarCorreoEnvio(d: Omit<DatosCorreoEnvio, "email">, sitio: string, prueba: boolean) {
  const enlace = `${sitio}/checkout/resultado?pedido=${d.id}`;
  const asunto = `${prueba ? "[PRUEBA] " : ""}PokeMart: tu pedido #${d.numero} va en camino`;
  const texto = [
    `¡Tu pedido #${d.numero} va en camino!`,
    "",
    `Paquetería: ${d.paqueteria}`,
    `Número de guía: ${d.guia}`,
    "",
    "Con el número de guía puedes seguir tu envío en el sitio de la paquetería.",
    `Tu pedido: ${enlace}`,
    "",
    AVISO_INDEPENDIENTE,
  ].join("\n");
  const html = `<!doctype html>
<html lang="es-MX"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1d1d1f;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px">¡Tu pedido #${d.numero} va en camino!</h1>
<p>Paquetería: <strong>${escapar(d.paqueteria)}</strong><br>Número de guía: <strong>${escapar(d.guia)}</strong></p>
<p>Con el número de guía puedes seguir tu envío en el sitio de la paquetería.</p>
<p><a href="${escapar(enlace)}" style="color:#0071e3">Ver mi pedido</a></p>
<p style="font-size:12px;color:#6e6e73">${escapar(AVISO_INDEPENDIENTE)}</p>
</body></html>`;
  return { asunto, html, texto };
}

export async function enviarCorreoEnvio(
  pedidoId: string,
  deps: DependenciasCorreoEnvio = reales,
): Promise<"enviado" | "omitido" | "error"> {
  try {
    if (!deps.configurado()) return "omitido";
    if (!(await deps.reclamar(pedidoId))) return "omitido";

    let enviado = false;
    try {
      const datos = await deps.datos(pedidoId);
      const destino = datos ? deps.destinatario(datos.email) : null;
      if (datos && destino) {
        const correo = armarCorreoEnvio(datos, deps.sitio(), destino.redirigido);
        enviado =
          (await deps.enviar({
            para: destino.para,
            asunto: correo.asunto,
            html: correo.html,
            texto: correo.texto,
            llaveIdempotencia: `pedido-envio-${pedidoId}`,
            pedidoId,
          })) === "enviado";
      } else {
        registrarError("correo/envio/sin_destino", undefined, { pedido: pedidoId });
      }
    } catch (error) {
      registrarError("correo/envio", error, { pedido: pedidoId });
    }

    if (enviado) {
      await deps.marcar(pedidoId);
      registrarInfo("correo/envio", { pedido: pedidoId, resultado: "enviado" });
      return "enviado";
    }
    await deps.liberar(pedidoId);
    return "error";
  } catch (error) {
    registrarError("correo/envio", error, { pedido: pedidoId });
    return "error";
  }
}
