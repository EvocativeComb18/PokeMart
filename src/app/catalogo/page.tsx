import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormularioFiltros } from "@/components/catalogo/formulario-filtros";
import { TarjetaProducto } from "@/components/catalogo/tarjeta-producto";
import { CONTENEDOR } from "@/components/contenedor";
import { tituloPagina } from "@/config/marca";
import {
  LIMITE_CATALOGO,
  hayFiltrosActivos,
  leerFiltros,
  listarProductos,
  listarOpcionesFiltro,
  type ParametrosURL,
} from "@/lib/catalogo";

export const metadata: Metadata = {
  title: tituloPagina("Catálogo"),
  description:
    "Explora cartas sueltas y productos sellados de Pokémon. Precios en MXN.",
};

// El título se envía de inmediato. Los filtros y resultados dependen de la
// URL (searchParams), que solo se conoce al recibir la petición, así que van
// dentro de <Suspense> (requisito de cacheComponents en Next 16).
export default function CatalogoPage({ searchParams }: PageProps<"/catalogo">) {
  return (
    <div className={`pt-14 ${CONTENEDOR}`}>
      <h1 className="text-[clamp(34px,5vw,56px)] leading-[1.05] font-bold tracking-[-0.03em]">
        Catálogo
      </h1>
      <p className="mt-3 max-w-[40ch] text-[17px] text-muted">
        Cartas sueltas con su estado de conservación y productos sellados.
      </p>

      <Suspense fallback={<Cargando />}>
        <Resultados searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Resultados({ searchParams }: { searchParams: Promise<ParametrosURL> }) {
  const params = await searchParams;
  const opciones = await listarOpcionesFiltro();
  const filtros = leerFiltros(params, opciones);
  const resultado = await listarProductos(filtros);
  // listarProductos trae uno de más para saber si hay página siguiente.
  const hayMas = resultado.length > LIMITE_CATALOGO;
  const productos = resultado.slice(0, LIMITE_CATALOGO);
  const paginado = filtros.pagina > 1 || hayMas;
  // Enlace a otra página conservando los demás parámetros de la URL.
  const enlacePagina = (n: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (k !== "pagina" && typeof v === "string" && v) q.set(k, v);
    }
    if (n > 1) q.set("pagina", String(n));
    const texto = q.toString();
    return texto ? `/catalogo?${texto}` : "/catalogo";
  };

  return (
    <div className="mt-8">
      <FormularioFiltros filtros={filtros} opciones={opciones} />

      <p className="mt-6 text-[13px] text-muted">
        {paginado && `Página ${filtros.pagina} · `}
        {productos.length === 1 ? "1 producto" : `${productos.length} productos`}
      </p>

      {productos.length > 0 ? (
        <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {productos.map((producto) => (
            <TarjetaProducto key={producto.id} producto={producto} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-[22px] bg-surface px-6 py-12 text-center">
          {filtros.pagina > 1 ? (
            <p className="text-[19px] font-semibold">
              No hay más productos en esta página.{" "}
              <Link href={enlacePagina(1)} className="text-accent hover:underline">
                Volver a la primera
              </Link>
              .
            </p>
          ) : hayFiltrosActivos(filtros) ? (
            <>
              <p className="text-[19px] font-semibold">
                No encontramos productos con esos filtros.
              </p>
              <p className="mt-2 text-[15px] text-muted">
                Prueba con menos filtros o{" "}
                <Link href="/catalogo" className="text-accent hover:underline">
                  ve todo el catálogo
                </Link>
                .
              </p>
            </>
          ) : (
            <p className="text-[19px] font-semibold">
              Todavía no hay productos en el catálogo.
            </p>
          )}
        </div>
      )}

      {paginado && (
        <nav aria-label="Páginas del catálogo" className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[17px]">
          {filtros.pagina > 1 ? (
            <Link href={enlacePagina(filtros.pagina - 1)} rel="prev" className="inline-flex min-h-11 items-center px-2 text-accent hover:underline">
              ← Anterior
            </Link>
          ) : (
            <span aria-hidden className="text-muted">← Anterior</span>
          )}
          <span className="text-muted">Página {filtros.pagina}</span>
          {hayMas ? (
            <Link href={enlacePagina(filtros.pagina + 1)} rel="next" className="inline-flex min-h-11 items-center px-2 text-accent hover:underline">
              Siguiente →
            </Link>
          ) : (
            <span aria-hidden className="text-muted">Siguiente →</span>
          )}
        </nav>
      )}
    </div>
  );
}

function Cargando() {
  return (
    <p className="mt-8 text-[15px] text-muted" role="status">
      Cargando productos…
    </p>
  );
}
