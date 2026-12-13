import type { ReactNode } from "react";
import { CONTENEDOR } from "./contenedor";

// Piezas de las páginas legales (/terminos y /privacidad).
// Son BORRADORES: el aviso de arriba se quita cuando Javi complete los datos
// marcados [PENDIENTE: ...] y una persona abogada los revise.

export function DocumentoLegal({
  titulo,
  actualizado,
  children,
}: {
  titulo: string;
  actualizado: string;
  children: ReactNode;
}) {
  return (
    <article className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <div className="max-w-[760px]">
        <p
          role="note"
          className="rounded-[18px] border border-[#ffd60a]/40 bg-[#ffd60a]/10 p-4 text-[15px]"
        >
          <strong>Borrador.</strong> Este documento todavía no es definitivo: faltan datos de la
          tienda (marcados como PENDIENTE) y una revisión legal.
        </p>
        <h1 className="mt-8 text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
          {titulo}
        </h1>
        <p className="mt-2 text-[15px] text-muted">Última actualización: {actualizado}</p>
        <div className="mt-8 space-y-4 text-[17px] leading-relaxed text-[#c7c7cc] [&_a]:text-accent [&_a:hover]:underline [&_h2]:mt-10 [&_h2]:text-[24px] [&_h2]:font-semibold [&_h2]:text-text [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-text">
          {children}
        </div>
      </div>
    </article>
  );
}

// Dato que debe dar Javi. Se ve resaltado para que nadie lo pase por alto.
export function Pendiente({ children }: { children: ReactNode }) {
  return (
    <mark className="rounded bg-[#ffd60a]/20 px-1 text-[#ffd60a]">[PENDIENTE: {children}]</mark>
  );
}
