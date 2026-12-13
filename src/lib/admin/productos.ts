import "server-only";

// Productos para el panel de admin, con la SESIÓN del admin (llave pública +
// cookie). RLS de 0002_productos.sql decide: solo is_admin() ve borradores,
// inserta y edita. NO se usa la llave secreta (service_role).
//
// Registros: solo el código de error y el id del producto.

import { registrarError } from "@/lib/registro";
import { createClient } from "@/lib/supabase/server";
import type { DatosProducto } from "./validar-producto";
import type { ResultadoEscritura } from "./guardar-producto";

const COLUMNAS =
  "id, slug, tipo, nombre, edicion, rareza, estado, idioma, precio_centavos, cantidad, descripcion, fotos, activa, created_at, updated_at";

export type ProductoAdmin = {
  id: string;
  slug: string;
  tipo: string;
  nombre: string;
  edicion: string;
  rareza: string | null;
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

export type FiltroPublicacion = "todos" | "borrador" | "publicado";
export const LIMITE_LISTA_ADMIN = 200;

export async function listarProductosAdmin(filtro: FiltroPublicacion): Promise<ProductoAdmin[]> {
  const supabase = await createClient();
  let consulta = supabase
    .from("productos")
    .select(COLUMNAS)
    .order("updated_at", { ascending: false })
    .limit(LIMITE_LISTA_ADMIN);
  if (filtro === "borrador") consulta = consulta.eq("activa", false);
  if (filtro === "publicado") consulta = consulta.eq("activa", true);
  const { data, error } = await consulta.returns<ProductoAdmin[]>();
  if (error) {
    registrarError("admin/productos/listar", error);
    throw new Error("No se pudieron leer los productos.");
  }
  return data ?? [];
}

export async function contarProductosAdmin(): Promise<{ borradores: number; publicados: number }> {
  const supabase = await createClient();
  const [b, p] = await Promise.all([
    supabase.from("productos").select("id", { count: "exact", head: true }).eq("activa", false),
    supabase.from("productos").select("id", { count: "exact", head: true }).eq("activa", true),
  ]);
  if (b.error || p.error) {
    registrarError("admin/productos/contar", b.error ?? p.error);
    throw new Error("No se pudieron contar los productos.");
  }
  return { borradores: b.count ?? 0, publicados: p.count ?? 0 };
}

export async function obtenerProductoAdmin(id: string): Promise<ProductoAdmin | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("productos")
    .select(COLUMNAS)
    .eq("id", id)
    .returns<ProductoAdmin[]>()
    .maybeSingle();
  if (error) {
    registrarError("admin/productos/obtener", error, { producto: id });
    throw new Error("No se pudo leer el producto.");
  }
  return data ?? null;
}

function motivoDeError(codigo: string | undefined): ResultadoEscritura & { ok: false } {
  // 23505: único (slug repetido). 23514/23502/22P02: CHECK, nulo o formato.
  // 42501: sin permiso (RLS). El resto: error genérico.
  if (codigo === "23505") return { ok: false, motivo: "slug_repetido" };
  if (codigo === "23514" || codigo === "23502" || codigo === "22P02") return { ok: false, motivo: "invalido" };
  if (codigo === "42501") return { ok: false, motivo: "no_autorizado" };
  return { ok: false, motivo: "error" };
}

export async function insertarProducto(datos: DatosProducto): Promise<ResultadoEscritura> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("productos").insert(datos).select("id").single();
  if (error || !data) {
    registrarError("admin/productos/insertar", error);
    return motivoDeError(error?.code);
  }
  return { ok: true, id: (data as { id: string }).id };
}

// Edita SOLO si updated_at sigue igual al que vio el formulario. Cualquier
// cambio (otro admin, o crear_pedido descontando stock: el trigger cambia
// updated_at) hace que no se guarde nada.
export async function actualizarProducto(
  id: string,
  datos: DatosProducto,
  actualizadoEn: string,
): Promise<ResultadoEscritura> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("productos")
    .update(datos)
    .eq("id", id)
    .eq("updated_at", actualizadoEn)
    .select("id");
  if (error) {
    registrarError("admin/productos/actualizar", error, { producto: id });
    return motivoDeError(error.code);
  }
  if (Array.isArray(data) && data.length === 1) return { ok: true, id };
  // 0 filas: no existe, cambió mientras se editaba o RLS no dejó escribir.
  let actual: ProductoAdmin | null;
  try {
    actual = await obtenerProductoAdmin(id);
  } catch {
    return { ok: false, motivo: "error" };
  }
  if (!actual) return { ok: false, motivo: "no_existe" };
  // Solo es un cambio concurrente si updated_at de verdad es otro; si es el
  // mismo, la base no dejó escribir (por ejemplo, ya no es admin).
  return { ok: false, motivo: actual.updated_at !== actualizadoEn ? "cambio_concurrente" : "no_autorizado" };
}
