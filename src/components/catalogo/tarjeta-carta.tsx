import Link from "next/link";
import { CartaImagen } from "@/components/carta-imagen";
import { formatoMXN } from "@/lib/dinero";
import type { Carta } from "@/types/carta";
import { Disponibilidad } from "./disponibilidad";

// Una carta en la cuadrícula del catálogo.
export function TarjetaCarta({ carta }: { carta: Carta }) {
  return (
    <li>
      <Link
        href={`/catalogo/${carta.slug}`}
        className="group block rounded-[22px] bg-surface p-4 transition-colors hover:bg-surface-2"
      >
        <CartaImagen
          nombre={carta.nombre}
          slug={carta.slug}
          fotos={carta.fotos}
          className={carta.cantidad > 0 ? "" : "opacity-60"}
        />
        <h2 className="mt-4 text-[17px] leading-tight font-semibold">{carta.nombre}</h2>
        <p className="mt-1 text-[13px] text-muted">
          {carta.edicion} · {carta.estado} · {carta.idioma}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[17px] font-semibold">
            {formatoMXN(carta.precioCentavos)}
          </span>
          <Disponibilidad cantidad={carta.cantidad} />
        </div>
      </Link>
    </li>
  );
}
