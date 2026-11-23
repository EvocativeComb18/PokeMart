import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

// Cliente para el servidor (Server Components, Server Actions, Route Handlers).
// Lee la sesión de las cookies; usa la clave anon, así que RLS aplica con los
// permisos del usuario conectado. Crea uno nuevo en cada petición.
export async function createClient() {
  const { url, anonKey } = supabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // En un Server Component no se pueden escribir cookies.
          // No pasa nada: src/proxy.ts ya renueva la sesión en cada petición.
        }
      },
    },
  });
}
