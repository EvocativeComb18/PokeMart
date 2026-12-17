"use client";

import Link from "next/link";
import { contarPiezas, useCarrito } from "@/lib/carrito/almacen";

// Enlace "Carrito" con contador (estilo .bag del mockup). El número sale del
// navegador y es solo informativo; la página /carrito lo confirma con el servidor.
export function IconoCarrito({ actual }: { actual: boolean }) {
  const piezas = contarPiezas(useCarrito());
  const texto = piezas === 1 ? "1 pieza" : `${piezas} piezas`;

  return (
    <Link
      href="/carrito"
      aria-current={actual ? "page" : undefined}
      aria-label={`Carrito, ${texto}`}
      className="inline-flex min-h-11 items-center text-[#c7c7cc] hover:text-white aria-[current=page]:text-white"
    >
      Carrito
      <span
        aria-hidden="true"
        className="ml-1.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-[9px] bg-accent px-[5px] text-[11px] font-semibold text-white tabular-nums"
      >
        {piezas > 99 ? "99+" : piezas}
      </span>
    </Link>
  );
}
