import Link from "next/link";
import { MAX_BUSQUEDA } from "@/lib/catalogo/filtros";
import {
  ESTADOS,
  IDIOMAS,
  ORDENES,
  TIPOS,
  type FiltrosCatalogo,
  type OpcionesFiltro,
} from "@/types/producto";

// Formulario de filtros. Es un <form method="get"> normal: funciona sin
// JavaScript y deja los filtros en la URL (se pueden compartir o guardar).
// El servidor vuelve a validar todo lo que llega.

// 16 px: con menos, el iPhone hace zoom al tocar el campo. py-2.5: unos 44 px
// de alto (área táctil mínima recomendada).
const campo =
  "mt-1 w-full rounded-xl border border-line bg-black px-3 py-2.5 text-[16px] text-text";
const etiqueta = "block text-[13px] text-muted";

function centavosAPesos(c: number | undefined): string {
  if (c === undefined) return "";
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2);
}

type Props = { filtros: FiltrosCatalogo; opciones: OpcionesFiltro };

type Opcion = string | { readonly valor: string; readonly etiqueta: string };

function Selector({
  id,
  texto,
  valor,
  opciones,
  textoTodos = "Todos",
}: {
  id: string;
  texto: string;
  valor: string | undefined;
  opciones: readonly Opcion[];
  textoTodos?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className={etiqueta}>
        {texto}
      </label>
      <select id={id} name={id} defaultValue={valor ?? ""} className={campo}>
        <option value="">{textoTodos}</option>
        {opciones.map((o) => {
          const { valor: v, etiqueta: e } =
            typeof o === "string" ? { valor: o, etiqueta: o } : o;
          return (
            <option key={v} value={v}>
              {e}
            </option>
          );
        })}
      </select>
    </div>
  );
}

export function FormularioFiltros({ filtros, opciones }: Props) {
  return (
    <section role="search" aria-label="Filtros del catálogo">
      <form
        method="get"
        action="/catalogo"
        // key: si cambian los filtros de la URL, el formulario se reinicia
        // con los valores nuevos.
        key={JSON.stringify(filtros)}
        className="rounded-[22px] bg-surface p-5"
      >
        <div className="grid gap-4 md:grid-cols-4">
          <div className="md:col-span-3">
            <label htmlFor="q" className={etiqueta}>
              Buscar por nombre
            </label>
            <input
              id="q"
              name="q"
              type="search"
              maxLength={MAX_BUSQUEDA}
              defaultValue={filtros.busqueda ?? ""}
              placeholder="Ej. Charizard"
              className={campo}
            />
          </div>
          <Selector
            id="tipo"
            texto="Tipo"
            valor={filtros.tipo}
            opciones={TIPOS}
            textoTodos="Todo"
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <Selector id="estado" texto="Estado de la carta" valor={filtros.estado} opciones={ESTADOS} />
          <Selector id="idioma" texto="Idioma" valor={filtros.idioma} opciones={IDIOMAS} />
          <Selector
            id="edicion"
            texto="Edición"
            valor={filtros.edicion}
            opciones={opciones.ediciones}
          />
          <Selector
            id="rareza"
            texto="Rareza"
            valor={filtros.rareza}
            opciones={opciones.rarezas}
          />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-4">
          <fieldset className="col-span-2 grid grid-cols-2 gap-4">
            <legend className="sr-only">Precio en pesos</legend>
            <div>
              <label htmlFor="min" className={etiqueta}>
                Precio mínimo (MXN)
              </label>
              <input
                id="min"
                name="min"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                defaultValue={centavosAPesos(filtros.precioMinCentavos)}
                className={campo}
              />
            </div>
            <div>
              <label htmlFor="max" className={etiqueta}>
                Precio máximo (MXN)
              </label>
              <input
                id="max"
                name="max"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                defaultValue={centavosAPesos(filtros.precioMaxCentavos)}
                className={campo}
              />
            </div>
          </fieldset>

          <div>
            <label htmlFor="orden" className={etiqueta}>
              Ordenar por
            </label>
            <select
              id="orden"
              name="orden"
              defaultValue={filtros.orden}
              className={campo}
            >
              {ORDENES.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.etiqueta}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="flex min-h-11 items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                name="disponibles"
                value="1"
                defaultChecked={filtros.soloDisponibles}
                className="size-5 accent-accent"
              />
              Solo disponibles
            </label>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            className="min-h-11 rounded-full bg-accent px-5 py-2.5 text-[15px] text-white transition-colors hover:bg-accent-press"
          >
            Aplicar filtros
          </button>
          <Link href="/catalogo" className="inline-flex min-h-11 items-center text-[15px] text-accent hover:underline">
            Limpiar filtros
          </Link>
        </div>
      </form>
    </section>
  );
}
