import type { ReactNode } from "react";
import { esPendiente, type Dato } from "@/config/negocio";
import { CONTENEDOR } from "./contenedor";

// Piezas de las páginas legales e informativas (/terminos, /privacidad,
// /envios-y-devoluciones, /preguntas-frecuentes). Los datos del negocio salen
// de src/config/negocio.ts; los que falten se ven como [PENDIENTE: ...].
// Términos y Aviso de privacidad son BORRADORES hasta que Javi complete los
// datos y una persona abogada los revise (entonces se pasa borrador={false}
// y se quita el noindex, solo cuando Fernando lo diga).

export function DocumentoLegal({
  titulo,
  actualizado,
  borrador = true,
  children,
}: {
  titulo: string;
  actualizado: string;
  /** Muestra el aviso amarillo de borrador. */
  borrador?: boolean;
  children: ReactNode;
}) {
  return (
    <article className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <div className="max-w-[760px]">
        {borrador && (
          <p
            role="note"
            className="mb-8 rounded-[18px] border border-[#ffd60a]/40 bg-[#ffd60a]/10 p-4 text-[15px]"
          >
            <strong>Borrador.</strong> Este documento todavía no es definitivo: faltan datos de la
            tienda (marcados como PENDIENTE) y una revisión legal.
          </p>
        )}
        <h1 className="text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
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

// Un dato de src/config/negocio.ts: su valor (o lo que arme `children`) o,
// si sigue pendiente, el aviso [PENDIENTE: ...] resaltado.
export function DatoNegocio<T>({
  dato,
  children,
}: {
  dato: Dato<T>;
  children?: (valor: T) => ReactNode;
}) {
  if (esPendiente(dato)) return <Pendiente>{dato.descripcion}</Pendiente>;
  return <>{children ? children(dato) : String(dato)}</>;
}
