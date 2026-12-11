import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormularioFiltros } from "@/components/catalogo/formulario-filtros";
import { TarjetaProducto } from "@/components/catalogo/tarjeta-producto";
import { CONTENEDOR } from "@/components/contenedor";
import {
  LIMITE_CATALOGO,
  hayFiltrosActivos,
  leerFiltros,
  listarProductos,
  listarOpcionesFiltro,
  type ParametrosURL,
} from "@/lib/catalogo";

export const metadata: Metadata = {
  title: "Catálogo | PokeMart",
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
  const productos = await listarProductos(filtros);

  return (
    <div className="mt-8">
      <FormularioFiltros filtros={filtros} opciones={opciones} />

      <p className="mt-6 text-[13px] text-muted">
        {productos.length === 1 ? "1 producto" : `${productos.length} productos`}
        {productos.length === LIMITE_CATALOGO &&
          ` (se muestran las primeras ${LIMITE_CATALOGO})`}
      </p>

      {productos.length > 0 ? (
        <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {productos.map((producto) => (
            <TarjetaProducto key={producto.id} producto={producto} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-[22px] bg-surface px-6 py-12 text-center">
          {hayFiltrosActivos(filtros) ? (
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
