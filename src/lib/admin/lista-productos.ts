// Lista de productos del panel: búsqueda por nombre y filtro por estado.
// Núcleo sin Next ni "server-only" (pruebas/admin/prueba-panel-productos.ts).
//
// - Búsqueda: igual que el catálogo público, sin acentos ni mayúsculas
//   (columna generada nombre_busqueda de 0002) y con los comodines de LIKE
//   escapados: lo que escribe el admin se busca literal.
// - Filtro: todos, borrador, publicado o "pocas" (POCAS_PIEZAS o menos,
//   incluye agotados) para saber qué reponer.
// Los valores raros de la URL se ignoran (se usa "todos" y sin búsqueda).

import { escaparLike, limpiarTextoBusqueda, normalizarBusqueda } from "@/lib/catalogo/busqueda";

export type FiltroEstadoAdmin = "todos" | "borrador" | "publicado" | "pocas";

export const FILTROS_ADMIN: readonly { valor: FiltroEstadoAdmin; etiqueta: string }[] = [
  { valor: "todos", etiqueta: "Todos" },
  { valor: "borrador", etiqueta: "Borradores" },
  { valor: "publicado", etiqueta: "Publicados" },
  { valor: "pocas", etiqueta: "Pocas piezas" },
];

/** "Pocas piezas": esta cantidad o menos (0 = agotado). */
export const POCAS_PIEZAS = 3;
export const MAX_BUSQUEDA_ADMIN = 60;

export type FiltrosAdmin = { estado: FiltroEstadoAdmin; busqueda?: string };

function primero(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export function leerFiltrosAdmin(params: Record<string, string | string[] | undefined>): FiltrosAdmin {
  const estado = FILTROS_ADMIN.find((f) => f.valor === primero(params.estado))?.valor ?? "todos";
  const busqueda = limpiarTextoBusqueda(primero(params.q), MAX_BUSQUEDA_ADMIN);
  return busqueda ? { estado, busqueda } : { estado };
}

/** Enlace a la lista con estos filtros (para los botones de filtro). */
export function enlaceListaAdmin(f: FiltrosAdmin): string {
  const p = new URLSearchParams();
  if (f.estado !== "todos") p.set("estado", f.estado);
  if (f.busqueda) p.set("q", f.busqueda);
  const q = p.toString();
  return q ? `/admin/productos?${q}` : "/admin/productos";
}

// Condiciones para la consulta de Supabase (cada una es .eq, .lte o .ilike
// con su columna y valor). Lista pura para poder probarla sin la base.
export type Condicion =
  | { metodo: "eq"; columna: "activa"; valor: boolean }
  | { metodo: "lte"; columna: "cantidad"; valor: number }
  | { metodo: "ilike"; columna: "nombre_busqueda"; valor: string };

export function condicionesAdmin(f: FiltrosAdmin): Condicion[] {
  const c: Condicion[] = [];
  if (f.estado === "borrador") c.push({ metodo: "eq", columna: "activa", valor: false });
  if (f.estado === "publicado") c.push({ metodo: "eq", columna: "activa", valor: true });
  if (f.estado === "pocas") c.push({ metodo: "lte", columna: "cantidad", valor: POCAS_PIEZAS });
  if (f.busqueda) {
    c.push({ metodo: "ilike", columna: "nombre_busqueda", valor: `%${escaparLike(normalizarBusqueda(f.busqueda))}%` });
  }
  return c;
}
