// Lectura y validación de los filtros del catálogo que vienen en la URL.
// Corre en el servidor. Regla: todo valor desconocido o inválido se ignora
// (como si no se hubiera mandado), nunca se pasa tal cual a la base de datos.

import { pesosACentavos } from "@/lib/dinero";
import {
  ESTADOS,
  IDIOMAS,
  ORDENES,
  TIPOS,
  type Estado,
  type FiltrosCatalogo,
  type Idioma,
  type OpcionesFiltro,
  type Orden,
  type Tipo,
} from "@/types/producto";

// Productos por página del catálogo.
export const LIMITE_CATALOGO = 48;
// Página máxima aceptada en la URL (evita desplazamientos enormes).
export const MAX_PAGINA = 500;

export const MAX_BUSQUEDA = 60;

// Igual que el CHECK de slug en 0002_productos.sql.
const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export function esSlugValido(slug: string): boolean {
  return slug.length <= 120 && SLUG_VALIDO.test(slug);
}

export type ParametrosURL = Record<string, string | string[] | undefined>;

// Si un parámetro viene repetido (?estado=a&estado=b) se toma el primero.
function primero(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

function enLista<T extends string>(
  lista: readonly T[],
  valor: string | undefined,
): T | undefined {
  return lista.find((opcion) => opcion === valor);
}

// Texto de búsqueda: sin caracteres de control ni "*" (PostgREST lo trata
// como comodín), espacios repetidos colapsados y máximo 60 caracteres.
function limpiarBusqueda(valor: string | undefined): string | undefined {
  if (!valor) return undefined;
  const limpio = valor
    .replace(/[\p{Cc}*]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_BUSQUEDA)
    .trim();
  return limpio || undefined;
}

export function leerFiltros(
  params: ParametrosURL,
  opciones: OpcionesFiltro,
): FiltrosCatalogo {
  let min = pesosACentavos(primero(params.min) ?? "") ?? undefined;
  let max = pesosACentavos(primero(params.max) ?? "") ?? undefined;
  // Si vienen al revés (mínimo mayor que máximo), se intercambian.
  if (min !== undefined && max !== undefined && min > max) {
    [min, max] = [max, min];
  }

  const valoresOrden = ORDENES.map((o) => o.valor);
  const valoresTipo = TIPOS.map((t) => t.valor);

  return {
    busqueda: limpiarBusqueda(primero(params.q)),
    tipo: enLista<Tipo>(valoresTipo, primero(params.tipo)),
    estado: enLista<Estado>(ESTADOS, primero(params.estado)),
    idioma: enLista<Idioma>(IDIOMAS, primero(params.idioma)),
    // Edición y rareza: solo se aceptan valores que existen en productos activos.
    edicion: enLista(opciones.ediciones, primero(params.edicion)),
    rareza: enLista(opciones.rarezas, primero(params.rareza)),
    precioMinCentavos: min,
    precioMaxCentavos: max,
    soloDisponibles: primero(params.disponibles) === "1",
    orden: enLista<Orden>(valoresOrden, primero(params.orden)) ?? "recientes",
    pagina: leerPagina(primero(params.pagina)),
  };
}

// ¿Hay algún filtro activo (aparte del orden)? Sirve para el mensaje de
// "sin resultados" y el botón de limpiar.
export function hayFiltrosActivos(f: FiltrosCatalogo): boolean {
  return Boolean(
    f.busqueda ||
      f.tipo ||
      f.estado ||
      f.idioma ||
      f.edicion ||
      f.rareza ||
      f.precioMinCentavos !== undefined ||
      f.precioMaxCentavos !== undefined ||
      f.soloDisponibles,
  );
}

// "3" -> 3. Cualquier otra cosa (vacío, 0, negativo, decimal, letras,
// demasiado grande) -> 1.
export function leerPagina(valor: string | undefined): number {
  if (!valor || !/^\d{1,4}$/.test(valor)) return 1;
  const n = Number(valor);
  return n >= 1 && n <= MAX_PAGINA ? n : 1;
}
