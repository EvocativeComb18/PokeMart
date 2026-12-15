// Fuente de datos LOCAL: en memoria, con los productos reales (reales.ts) y
// los de ejemplo (ejemplo.ts).
// Debe comportarse igual que supabase.ts para que cambiar de fuente no
// cambie lo que ve el usuario.

import type { Producto, FiltrosCatalogo, FuenteCatalogo } from "@/types/producto";
import { normalizarBusqueda } from "./busqueda";
import { PRODUCTOS_EJEMPLO } from "./ejemplo";
import { PRODUCTOS_REALES } from "./reales";
import { LIMITE_CATALOGO, esSlugValido } from "./filtros";

const TODOS: Producto[] = [...PRODUCTOS_REALES, ...PRODUCTOS_EJEMPLO];
const activos = () => TODOS.filter((c) => c.activa);

function cumple(c: Producto, f: FiltrosCatalogo): boolean {
  if (f.busqueda) {
    // Sin acentos ni mayúsculas, igual que nombre_busqueda en Supabase.
    const texto = normalizarBusqueda(f.busqueda);
    if (!normalizarBusqueda(c.nombre).includes(texto)) return false;
  }
  if (f.tipo && c.tipo !== f.tipo) return false;
  if (f.estado && c.estado !== f.estado) return false;
  if (f.idioma && c.idioma !== f.idioma) return false;
  if (f.edicion && c.edicion !== f.edicion) return false;
  if (f.rareza && c.rareza !== f.rareza) return false;
  if (f.precioMinCentavos !== undefined && c.precioCentavos < f.precioMinCentavos)
    return false;
  if (f.precioMaxCentavos !== undefined && c.precioCentavos > f.precioMaxCentavos)
    return false;
  if (f.soloDisponibles && c.cantidad <= 0) return false;
  return true;
}

// Mismo orden que supabase.ts: el criterio elegido y, para desempatar,
// las más recientes primero y luego el id.
function comparar(f: FiltrosCatalogo) {
  return (a: Producto, b: Producto) => {
    if (f.orden === "precio-asc" && a.precioCentavos !== b.precioCentavos)
      return a.precioCentavos - b.precioCentavos;
    if (f.orden === "precio-desc" && a.precioCentavos !== b.precioCentavos)
      return b.precioCentavos - a.precioCentavos;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? -1 : 1;
  };
}

function unicosOrdenados(valores: string[]): string[] {
  return [...new Set(valores)].sort((a, b) => a.localeCompare(b, "es-MX"));
}

export const local: FuenteCatalogo = {
  async listarProductos(filtros) {
    return activos()
      .filter((c) => cumple(c, filtros))
      .sort(comparar(filtros))
      .slice((filtros.pagina - 1) * LIMITE_CATALOGO, filtros.pagina * LIMITE_CATALOGO + 1);
  },

  async obtenerProductoPorSlug(slug) {
    if (!esSlugValido(slug)) return null;
    return activos().find((c) => c.slug === slug) ?? null;
  },

  async listarOpcionesFiltro() {
    const productos = activos();
    return {
      ediciones: unicosOrdenados(productos.map((c) => c.edicion)),
      // Los sellados no tienen rareza: se omiten los nulos.
      rarezas: unicosOrdenados(
        productos.flatMap((c) => (c.rareza === null ? [] : [c.rareza])),
      ),
    };
  },

  async obtenerProductosPorIds(ids) {
    const buscados = new Set(ids);
    return activos().filter((c) => buscados.has(c.id));
  },
};
