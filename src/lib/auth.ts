import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type Admin = { id: string; email: string | undefined };

// Revisión de admin que SÍ cuenta. Llamarla en el layout de /admin, en cada
// página de /admin y en cada Server Action de admin.
// `cache` evita repetir la consulta varias veces en la misma petición.
export const requireAdmin = cache(async (): Promise<Admin> => {
  // Esperar a una petición real antes de revisar la sesión.
  // Con partialPrefetching, Next.js prerenderiza un "App Shell" que sí puede
  // leer cookies; ahí getUser() revisa el vencimiento de la sesión con
  // Date.now(), y Next.js no permite la hora actual durante un prerender.
  // connection() detiene el prerender en este punto: todo lo de abajo corre
  // solo al atender la petición, y nada de la sesión queda en el shell.
  await connection();

  const supabase = await createClient();

  // getUser() confirma el token con el servidor de Supabase Auth
  // (no confía solo en lo que dice la cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");

  // is_admin() es una función de la base de datos (ver supabase/migrations).
  const { data: isAdmin, error } = await supabase.rpc("is_admin");
  if (error || isAdmin !== true) notFound();

  return { id: user.id, email: user.email };
});
