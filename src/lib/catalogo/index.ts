import "server-only";

// Punto de entrada del catálogo. Las páginas importan SOLO de aquí, nunca
// directamente de local.ts o supabase.ts.

import { cache } from "react";
import type { FuenteCatalogo } from "@/types/carta";
import { local } from "./local";
// Para usar Supabase: descomenta esta línea y cambia `fuente` abajo.
// import { supabase } from "./supabase";

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  ⚠️  FUENTE DE DATOS DEL CATÁLOGO                                       ║
// ║                                                                      ║
// ║  local    = cartas de ejemplo (ejemplo.ts). SOLO PARA DESARROLLO.    ║
// ║  supabase = tabla public.cartas (requiere correr 0002_cartas.sql).   ║
// ║                                                                      ║
// ║  ANTES DE LANZAR: cambiar a `supabase`. Ver CLAUDE.md,               ║
// ║  sección "Pendientes antes de lanzar".                               ║
// ╚══════════════════════════════════════════════════════════════════════╝
const fuente: FuenteCatalogo = local;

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

export const listarCartas: FuenteCatalogo["listarCartas"] = (filtros) =>
  fuenteActiva().listarCartas(filtros);

// cache(): si la página y sus metadatos piden la misma carta en la misma
// petición, se consulta una sola vez. No guarda nada entre visitantes.
export const obtenerCartaPorSlug = cache<FuenteCatalogo["obtenerCartaPorSlug"]>(
  (slug) => fuenteActiva().obtenerCartaPorSlug(slug),
);

export const listarOpcionesFiltro: FuenteCatalogo["listarOpcionesFiltro"] = () =>
  fuenteActiva().listarOpcionesFiltro();

export { LIMITE_CATALOGO, hayFiltrosActivos, leerFiltros } from "./filtros";
export type { ParametrosURL } from "./filtros";
