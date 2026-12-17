import Link from "next/link";
import { IconoCarrito } from "./carrito/icono-carrito";
import { CONTENEDOR } from "./contenedor";
import { Emblema } from "./emblema";
import { MARCA } from "@/config/marca";

// Barra de navegación compartida. `actual` marca la sección donde está el
// usuario (para lectores de pantalla y estilo).
export function SiteNav({ actual }: { actual?: "catalogo" | "carrito" }) {
  return (
    <nav
      aria-label="Principal"
      className={`sticky top-0 z-20 flex h-[52px] items-center justify-between border-b border-white/8 bg-black/72 backdrop-blur-xl backdrop-saturate-[1.8] ${CONTENEDOR}`}
    >
      <Link
        href="/"
        aria-label={`${MARCA.nombre}, inicio`}
        className="group flex min-h-11 min-w-0 items-center gap-2 text-[19px] font-semibold tracking-[-0.02em]"
      >
        <Emblema />
        <span>{MARCA.nombre}</span>
      </Link>
      <div className="flex items-center gap-4 text-[13px] sm:gap-6">
        <Link
          href="/catalogo"
          aria-current={actual === "catalogo" ? "page" : undefined}
          className="inline-flex min-h-11 items-center text-[#c7c7cc] hover:text-white aria-[current=page]:text-white"
        >
          Catálogo
        </Link>
        {/* En pantallas muy angostas se esconde para que la barra no se desborde. */}
        <Link href="/#por-que" className="hidden min-h-11 items-center text-[#c7c7cc] hover:text-white min-[380px]:inline-flex">
          Por qué {MARCA.nombre}
        </Link>
        <IconoCarrito actual={actual === "carrito"} />
      </div>
    </nav>
  );
}
