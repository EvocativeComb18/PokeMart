import "server-only";

// Productos ACTIVOS para sitemap.xml, con la llave pública (RLS: solo activos).
import { createClient } from "@supabase/supabase-js";
import { registrarError } from "@/lib/registro";
import { supabaseEnv } from "@/lib/supabase/env";
import { esSlugValido } from "./filtros";

export async function listarProductosParaSitemap(): Promise<{ slug: string; actualizado: string }[]> {
  const { url, anonKey } = supabaseEnv();
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase
    .from("productos")
    .select("slug, updated_at")
    .eq("activa", true)
    .order("updated_at", { ascending: false })
    .limit(5000)
    .returns<{ slug: string; updated_at: string }[]>();
  if (error) {
    registrarError("catalogo/sitemap", error);
    throw new Error("No se pudo leer el catálogo.");
  }
  return (data ?? []).filter((p) => esSlugValido(p.slug)).map((p) => ({ slug: p.slug, actualizado: p.updated_at }));
}
