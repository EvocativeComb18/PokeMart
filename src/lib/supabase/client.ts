import { createBrowserClient } from "@supabase/ssr";
import { supabaseEnv } from "./env";

// Cliente para componentes del navegador ("use client").
// Usa la clave anon: todo lo que haga pasa por RLS.
export function createClient() {
  const { url, anonKey } = supabaseEnv();
  return createBrowserClient(url, anonKey);
}
