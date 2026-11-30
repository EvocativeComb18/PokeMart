import "server-only";

// Fuente de datos SUPABASE: lee la tabla public.productos (0002_productos.sql).
//
// Reglas de seguridad de este archivo:
// - Cliente ANÓNIMO, sin cookies ni sesión: el catálogo es público y no
//   depende del login. RLS solo deja leer productos activos.
// - Aun así, cada consulta pide activa = true explícitamente: si algún día
//   se usara con la sesión de un admin, tampoco mostraría las inactivas.
// - Nunca se arma un filtro con texto del usuario dentro de .or(), .filter()
//   ni similares. Cada filtro va en su propio método (.eq, .ilike, .gte...)
//   con valores ya validados contra listas en filtros.ts.

import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import {
  ESTADOS,
  IDIOMAS,
  type Producto,
  type FuenteCatalogo,
} from "@/types/producto";
import { LIMITE_CATALOGO, esSlugValido } from "./filtros";

const COLUMNAS =
  "id, slug, nombre, edicion, rareza, estado, idioma, precio_centavos, cantidad, descripcion, fotos, activa, created_at, updated_at";

type FilaProducto = {
  id: string;
  slug: string;
  nombre: string;
  edicion: string;
  rareza: string;
  estado: string;
  idioma: string;
  precio_centavos: number;
  cantidad: number;
  descripcion: string;
  fotos: string[] | null;
  activa: boolean;
  created_at: string;
  updated_at: string;
};

function clienteAnonimo() {
  const { url, anonKey } = supabaseEnv();
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

// Fila de la base de datos -> Producto. Si estado o idioma no son válidos
// (no debería pasar por los CHECK), la fila se descarta.
function aProducto(f: FilaProducto): Producto | null {
  const estado = ESTADOS.find((e) => e === f.estado);
  const idioma = IDIOMAS.find((i) => i === f.idioma);
  if (!estado || !idioma) return null;
  return {
    id: f.id,
    slug: f.slug,
    nombre: f.nombre,
    edicion: f.edicion,
    rareza: f.rareza,
    estado,
    idioma,
    precioCentavos: f.precio_centavos,
    cantidad: f.cantidad,
    descripcion: f.descripcion,
    fotos: f.fotos ?? [],
    activa: f.activa,
    createdAt: f.created_at,
    updatedAt: f.updated_at,
  };
}

// Escapa los comodines de LIKE para que el texto se busque literal:
// \ (el propio carácter de escape), % (cualquier texto) y _ (un carácter).
// La coma no es especial en .ilike(), pero se escapa también como defensa
// por si este texto llegara a un filtro con listas. El "*" ya se quitó en
// filtros.ts porque PostgREST lo convierte en %.
function escaparLike(texto: string): string {
  return texto.replace(/[\\%_,]/g, (c) => `\\${c}`);
}

// Errores: se registran en el servidor con detalle y se lanza un mensaje
// genérico (no se muestran detalles de la base de datos al visitante).
function fallo(operacion: string, error: unknown): never {
  console.error(`[catalogo/supabase] ${operacion}:`, error);
  throw new Error("No se pudo cargar el catálogo.");
}

export const supabase: FuenteCatalogo = {
  async listarProductos(f) {
    let consulta = clienteAnonimo()
      .from("productos")
      .select(COLUMNAS)
      .eq("activa", true);

    if (f.busqueda) consulta = consulta.ilike("nombre", `%${escaparLike(f.busqueda)}%`);
    if (f.estado) consulta = consulta.eq("estado", f.estado);
    if (f.idioma) consulta = consulta.eq("idioma", f.idioma);
    if (f.edicion) consulta = consulta.eq("edicion", f.edicion);
    if (f.rareza) consulta = consulta.eq("rareza", f.rareza);
    if (f.precioMinCentavos !== undefined)
      consulta = consulta.gte("precio_centavos", f.precioMinCentavos);
    if (f.precioMaxCentavos !== undefined)
      consulta = consulta.lte("precio_centavos", f.precioMaxCentavos);
    if (f.soloDisponibles) consulta = consulta.gt("cantidad", 0);

    // Mismo orden que local.ts.
    if (f.orden === "precio-asc")
      consulta = consulta.order("precio_centavos", { ascending: true });
    if (f.orden === "precio-desc")
      consulta = consulta.order("precio_centavos", { ascending: false });
    consulta = consulta
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .limit(LIMITE_CATALOGO);

    const { data, error } = await consulta.returns<FilaProducto[]>();
    if (error) fallo("listarProductos", error);
    return (data ?? []).map(aProducto).filter((c): c is Producto => c !== null);
  },

  async obtenerProductoPorSlug(slug) {
    if (!esSlugValido(slug)) return null;
    const { data, error } = await clienteAnonimo()
      .from("productos")
      .select(COLUMNAS)
      .eq("slug", slug)
      .eq("activa", true)
      .returns<FilaProducto[]>()
      .maybeSingle();
    if (error) fallo("obtenerProductoPorSlug", error);
    return data ? aProducto(data) : null;
  },

  async listarOpcionesFiltro() {
    // Nota: Supabase devuelve como máximo 1000 filas por consulta. Alcanza de
    // sobra para la fase 1; si el inventario crece, conviene una vista.
    const { data, error } = await clienteAnonimo()
      .from("productos")
      .select("edicion, rareza")
      .eq("activa", true)
      .returns<{ edicion: string; rareza: string }[]>();
    if (error) fallo("listarOpcionesFiltro", error);
    const unicos = (v: string[]) =>
      [...new Set(v)].sort((a, b) => a.localeCompare(b, "es-MX"));
    return {
      ediciones: unicos((data ?? []).map((d) => d.edicion)),
      rarezas: unicos((data ?? []).map((d) => d.rareza)),
    };
  },
};
