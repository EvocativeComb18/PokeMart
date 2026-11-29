import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FormularioFiltros } from "@/components/catalogo/formulario-filtros";
import { TarjetaCarta } from "@/components/catalogo/tarjeta-carta";
import { CONTENEDOR } from "@/components/contenedor";
import {
  LIMITE_CATALOGO,
  hayFiltrosActivos,
  leerFiltros,
  listarCartas,
  listarOpcionesFiltro,
  type ParametrosURL,
} from "@/lib/catalogo";

export const metadata: Metadata = {
  title: "Catálogo | Holo",
  description:
    "Explora cartas Pokémon con fotos reales y estado de conservación. Precios en MXN.",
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
        Cada carta es una pieza única, con su estado de conservación.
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
  const cartas = await listarCartas(filtros);

  return (
    <div className="mt-8">
      <FormularioFiltros filtros={filtros} opciones={opciones} />

      <p className="mt-6 text-[13px] text-muted">
        {cartas.length === 1 ? "1 carta" : `${cartas.length} cartas`}
        {cartas.length === LIMITE_CATALOGO &&
          ` (se muestran las primeras ${LIMITE_CATALOGO})`}
      </p>

      {cartas.length > 0 ? (
        <ul className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {cartas.map((carta) => (
            <TarjetaCarta key={carta.id} carta={carta} />
          ))}
        </ul>
      ) : (
        <div className="mt-4 rounded-[22px] bg-surface px-6 py-12 text-center">
          {hayFiltrosActivos(filtros) ? (
            <>
              <p className="text-[19px] font-semibold">
                No encontramos cartas con esos filtros.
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
              Todavía no hay cartas en el catálogo.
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
      Cargando cartas…
    </p>
  );
}
