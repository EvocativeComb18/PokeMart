import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { comprobarAdmin, type Admin } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

export type { Admin } from "@/lib/admin/guard";

// Revisión de admin para PÁGINAS y el layout de /admin. Llamarla en el
// layout Y en cada página (Next genera layout y página en paralelo).
// `cache` evita repetir la consulta varias veces en la misma petición.
// Sin sesión: a /login. Con sesión sin ser admin: 404 (no revela el panel).
export const requireAdmin = cache(async (): Promise<Admin> => {
  // Esperar a una petición real antes de revisar la sesión.
  // Con partialPrefetching, Next.js prerenderiza un "App Shell" que sí puede
  // leer cookies; ahí getUser() revisa el vencimiento de la sesión con
  // Date.now(), y Next.js no permite la hora actual durante un prerender.
  // connection() detiene el prerender en este punto: todo lo de abajo corre
  // solo al atender la petición, y nada de la sesión queda en el shell.
  await connection();

  const resultado = await comprobarAdmin(await createClient());
  if (resultado.estado === "sin_sesion") redirect("/login?next=/admin");
  if (resultado.estado !== "admin") notFound();
  return resultado.admin;
});

// Revisión de admin para SERVER ACTIONS: se llama al inicio de CADA acción,
// antes de leer el formulario. No redirige: devuelve null si no es admin y
// la acción responde "No autorizado." sin tocar nada.
export async function verificarAdmin(): Promise<Admin | null> {
  const resultado = await comprobarAdmin(await createClient());
  return resultado.estado === "admin" ? resultado.admin : null;
}
