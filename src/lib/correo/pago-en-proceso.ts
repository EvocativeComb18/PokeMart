import "server-only";

// Correo "Tu pago está en proceso". Se manda UNA sola vez por pedido cuando
// Mercado Pago dice que el pago se está procesando (processing / in_process).
// Mismo mecanismo que los otros correos: reclamar_correo_proceso (atómico;
// 0009) -> enviar con Idempotency-Key "pedido-proceso-<id>" -> marcar o
// liberar. Nunca lanza errores. Sin RESEND_API_KEY no hace nada.
//
// Contenido: el pago está en proceso; el pedido NO se prepara hasta que se
// acredite; no pagues otra vez; qué pasa si se acredita después de que vence
// el pedido (se intenta volver a apartar las piezas y, si ya no hay, se
// reembolsa); enlace a /checkout/resultado?pedido=<id>. NO promete que las
// piezas estén apartadas. SIN nombre, teléfono ni dirección.

import { urlDelSitio } from "@/lib/mercadopago/api";
import {
  liberarCorreoProceso,
  marcarCorreoProcesoEnviado,
  obtenerDatosCorreoProceso,
  reclamarCorreoProceso,
} from "@/lib/pedidos/pedidos";
import { registrarError, registrarInfo } from "@/lib/registro";
import { escapar } from "./escapar";
import { correoConfigurado, destinatarioReal, enviarCorreo } from "./resend";

export type DependenciasCorreoProceso = {
  configurado: () => boolean;
  reclamar: (id: string) => Promise<boolean>;
  marcar: (id: string) => Promise<boolean>;
  liberar: (id: string) => Promise<boolean>;
  datos: (id: string) => Promise<{ email: string; id: string; numero: number } | null>;
  enviar: typeof enviarCorreo;
  destinatario: typeof destinatarioReal;
  sitio: () => string;
};

const reales: DependenciasCorreoProceso = {
  configurado: correoConfigurado,
  reclamar: reclamarCorreoProceso,
  marcar: marcarCorreoProcesoEnviado,
  liberar: liberarCorreoProceso,
  datos: obtenerDatosCorreoProceso,
  enviar: enviarCorreo,
  destinatario: destinatarioReal,
  sitio: () => urlDelSitio().origin,
};

const AVISO_INDEPENDIENTE =
  "PokeMart es una tienda independiente; no está afiliada ni respaldada por The Pokémon Company ni Nintendo.";

export function armarCorreoProceso(d: { id: string; numero: number }, sitio: string, prueba: boolean) {
  const enlace = `${sitio}/checkout/resultado?pedido=${d.id}`;
  const asunto = `${prueba ? "[PRUEBA] " : ""}PokeMart: el pago de tu pedido #${d.numero} está en proceso`;
  const parrafos = [
    `El pago de tu pedido #${d.numero} está en proceso: Mercado Pago todavía lo está revisando.`,
    "Tu pedido NO se prepara hasta que el pago se acredite. No vuelvas a pagar.",
    "Si el pago se acredita después de que venza el tiempo para pagar tu pedido, intentaremos volver a apartar tus piezas; si ya no hay, te reembolsaremos el pago por Mercado Pago.",
  ];
  const texto = [...parrafos, "", `Ver el estado de tu pedido: ${enlace}`, "", AVISO_INDEPENDIENTE].join("\n");
  const html = `<!doctype html>
<html lang="es-MX"><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#1d1d1f;max-width:560px;margin:0 auto;padding:24px">
<h1 style="font-size:22px">Tu pago está en proceso</h1>
${parrafos.map((p) => `<p>${escapar(p)}</p>`).join("\n")}
<p><a href="${escapar(enlace)}" style="color:#0071e3">Ver el estado de mi pedido</a></p>
<p style="font-size:12px;color:#6e6e73">${escapar(AVISO_INDEPENDIENTE)}</p>
</body></html>`;
  return { asunto, html, texto };
}

export async function enviarCorreoProceso(
  pedidoId: string,
  deps: DependenciasCorreoProceso = reales,
): Promise<"enviado" | "omitido" | "error"> {
  try {
    if (!deps.configurado()) return "omitido";
    if (!(await deps.reclamar(pedidoId))) return "omitido";
    let enviado = false;
    try {
      const datos = await deps.datos(pedidoId);
      const destino = datos ? deps.destinatario(datos.email) : null;
      if (datos && destino) {
        const c = armarCorreoProceso(datos, deps.sitio(), destino.redirigido);
        enviado =
          (await deps.enviar({
            para: destino.para,
            asunto: c.asunto,
            html: c.html,
            texto: c.texto,
            llaveIdempotencia: `pedido-proceso-${pedidoId}`,
            pedidoId,
          })) === "enviado";
      } else {
        registrarError("correo/proceso/sin_destino", undefined, { pedido: pedidoId });
      }
    } catch (error) {
      registrarError("correo/proceso", error, { pedido: pedidoId });
    }
    if (enviado) {
      await deps.marcar(pedidoId);
      registrarInfo("correo/proceso", { pedido: pedidoId, resultado: "enviado" });
      return "enviado";
    }
    await deps.liberar(pedidoId);
    return "error";
  } catch (error) {
    registrarError("correo/proceso", error, { pedido: pedidoId });
    return "error";
  }
}
