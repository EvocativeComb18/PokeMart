import "server-only";

// Punto de entrada del catálogo. Las páginas importan SOLO de aquí, nunca
// directamente de local.ts o supabase.ts.

import { cache } from "react";
import type { FuenteCatalogo } from "@/types/producto";
import { local } from "./local";
import { supabase } from "./supabase";

// ╔════════════════════════════════════════════════════════════════════════╗
// ║  ⚠️  FUENTE DE DATOS DEL CATÁLOGO                                     ║
// ║                                                                        ║
// ║  local    = en memoria: reales.ts + ejemplo.ts. SOLO DESARROLLO.       ║
// ║             (ejemplo.ts NO es stock real)                              ║
// ║  supabase = tabla public.productos (requiere 0002_productos.sql).      ║
// ║                                                                        ║
// ║  ANTES DE LANZAR: cambiar a `supabase`. Ver CLAUDE.md,                 ║
// ║  sección "Pendientes antes de lanzar".                                 ║
// ╚════════════════════════════════════════════════════════════════════════╝
const fuente: FuenteCatalogo = supabase;

// Candado: los datos de ejemplo nunca deben servirse en producción.
// VERCEL_ENV vale "production" solo en el despliegue de producción de Vercel
// (no en local ni en las vistas previas).
function fuenteActiva(): FuenteCatalogo {
  if (fuente === local && process.env.VERCEL_ENV === "production") {
    throw new Error(
      "El catálogo usa datos de ejemplo en producción. Cambia la fuente a supabase en src/lib/catalogo/index.ts.",
    );
  }
  return fuente;
}

export const listarProductos: FuenteCatalogo["listarProductos"] = (filtros) =>
  fuenteActiva().listarProductos(filtros);

// cache(): si la página y sus metadatos piden el mismo producto en la misma
// petición, se consulta una sola vez. No guarda nada entre visitantes.
export const obtenerProductoPorSlug = cache<FuenteCatalogo["obtenerProductoPorSlug"]>(
  (slug) => fuenteActiva().obtenerProductoPorSlug(slug),
);

export const listarOpcionesFiltro: FuenteCatalogo["listarOpcionesFiltro"] = () =>
  fuenteActiva().listarOpcionesFiltro();

// Sin cache() a propósito: el carrito siempre lee precio y stock actuales.
export const obtenerProductosPorIds: FuenteCatalogo["obtenerProductosPorIds"] = (ids) =>
  fuenteActiva().obtenerProductosPorIds(ids);

export { LIMITE_CATALOGO, hayFiltrosActivos, leerFiltros } from "./filtros";
export type { ParametrosURL } from "./filtros";
