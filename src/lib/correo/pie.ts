// Pie común de los correos a clientes: contacto (de src/config/negocio.ts,
// solo los datos que ya no estén pendientes) y el texto de tienda
// independiente (de src/config/marca.ts). Se arma en cada envío, así un
// cambio de nombre o de datos se refleja en el siguiente correo.

import { textoIndependiente } from "@/config/marca";
import { NEGOCIO, valor } from "@/config/negocio";
import { escapar } from "./escapar";

export function lineaContacto(): string | null {
  const correo = valor(NEGOCIO.correoContacto);
  const whatsapp = valor(NEGOCIO.whatsapp);
  const partes: string[] = [];
  if (correo) partes.push(`a ${correo}`);
  if (whatsapp && /^\d{10}$/.test(whatsapp)) partes.push(`por WhatsApp al ${whatsapp}`);
  if (partes.length === 0) return null;
  return `¿Dudas? Escríbenos ${partes.join(" o ")}.`;
}

export function pieCorreo(): { texto: string[]; html: string } {
  const contacto = lineaContacto();
  const independiente = textoIndependiente();
  return {
    texto: [...(contacto ? [contacto, ""] : []), independiente],
    html:
      (contacto ? `<p style="font-size:14px">${escapar(contacto)}</p>\n` : "") +
      `<p style="font-size:12px;color:#6e6e73">${escapar(independiente)}</p>`,
  };
}
