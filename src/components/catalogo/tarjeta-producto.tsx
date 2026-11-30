import Link from "next/link";
import { ProductoImagen } from "@/components/producto-imagen";
import { formatoMXN } from "@/lib/dinero";
import type { Producto } from "@/types/producto";
import { Disponibilidad } from "./disponibilidad";

// Un producto en la cuadrícula del catálogo.
export function TarjetaProducto({ producto }: { producto: Producto }) {
  return (
    <li>
      <Link
        href={`/catalogo/${producto.slug}`}
        className="group block rounded-[22px] bg-surface p-4 transition-colors hover:bg-surface-2"
      >
        <ProductoImagen
          nombre={producto.nombre}
          slug={producto.slug}
          tipo={producto.tipo}
          fotos={producto.fotos}
          sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
          className={producto.cantidad > 0 ? "" : "opacity-60"}
        />
        <h2 className="mt-4 text-[17px] leading-tight font-semibold">{producto.nombre}</h2>
        <p className="mt-1 text-[13px] text-muted">
          {producto.tipo === "producto_sellado"
            ? `Producto sellado · ${producto.edicion} · ${producto.idioma}`
            : `${producto.edicion} · ${producto.estado} · ${producto.idioma}`}
        </p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <span className="text-[17px] font-semibold">
            {formatoMXN(producto.precioCentavos)}
          </span>
          <Disponibilidad cantidad={producto.cantidad} />
        </div>
      </Link>
    </li>
  );
}
