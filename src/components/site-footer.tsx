import Link from "next/link";
import { MARCA, textoIndependiente } from "@/config/marca";
import { enlaceWhatsapp, NEGOCIO, valor } from "@/config/negocio";
import { CONTENEDOR } from "./contenedor";

// Pie de todas las páginas públicas. Nombre: src/config/marca.ts. Contacto:
// src/config/negocio.ts (solo lo que ya no esté pendiente).
// Enlaces con área táctil de 44 px de alto en celular (py-3), más juntos en
// pantallas grandes.
export function SiteFooter() {
  const correo = valor(NEGOCIO.correoContacto);
  const whatsapp = enlaceWhatsapp(valor(NEGOCIO.whatsapp));
  const horario = valor(NEGOCIO.horarioAtencion);
  const enlace = "inline-flex min-h-11 items-center hover:text-text hover:underline sm:min-h-0";
  return (
    <footer
      className={`mt-24 border-t border-line pt-5 pb-10 text-xs text-muted ${CONTENEDOR}`}
    >
      <nav aria-label="Información" className="flex flex-wrap gap-x-5">
        <Link href="/envios-y-devoluciones" className={enlace}>
          Envíos y devoluciones
        </Link>
        <Link href="/preguntas-frecuentes" className={enlace}>
          Preguntas frecuentes
        </Link>
        <Link href="/terminos" className={enlace}>
          Términos y condiciones
        </Link>
        <Link href="/privacidad" className={enlace}>
          Aviso de privacidad
        </Link>
      </nav>
      {(correo || whatsapp) && (
        <p className="mt-3">
          Contacto:{" "}
          {correo && (
            <a href={`mailto:${correo}`} className="hover:text-text hover:underline">
              {correo}
            </a>
          )}
          {correo && whatsapp && " · "}
          {whatsapp && (
            <a href={whatsapp} rel="noopener noreferrer" target="_blank" className="hover:text-text hover:underline">
              WhatsApp
            </a>
          )}
          {horario && ` · ${horario}`}
        </p>
      )}
      <p className="mt-3">© {MARCA.nombre}. Precios en pesos mexicanos (MXN).</p>
      <p className="mt-2">{textoIndependiente()}</p>
    </footer>
  );
}
