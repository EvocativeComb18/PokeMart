import Link from "next/link";
import type { ReactNode } from "react";

// Piezas visuales de /checkout/resultado. Sin "use client" ni "server-only":
// las usan la página (servidor) y EsperarConfirmacion (navegador).

export function Mensaje({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="max-w-[640px]">
      <h1 className="text-[clamp(28px,4vw,40px)] leading-[1.15] font-bold tracking-[-0.02em]">
        {titulo}
      </h1>
      <div className="mt-4 text-[17px] leading-relaxed text-[#c7c7cc]">{children}</div>
    </section>
  );
}

export function Acciones({ carrito = false }: { carrito?: boolean }) {
  return (
    <div className="mt-8 flex flex-wrap gap-3">
      {carrito && (
        <Link
          href="/carrito"
          className="rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press"
        >
          Ir a mi carrito
        </Link>
      )}
      <Link
        href="/catalogo"
        className="rounded-full bg-white/10 px-6 py-3 text-[17px] font-medium text-white hover:bg-white/15"
      >
        Ver catálogo
      </Link>
    </div>
  );
}
