import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { comprobarAdmin, exigirFactorMfa, type Admin } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

export type { Admin } from "@/lib/admin/guard";

// Revisión de admin para PÁGINAS y el layout de /admin. Llamarla en el
// layout Y en cada página (Next genera layout y página en paralelo).
// `cache` evita repetir la consulta varias veces en la misma petición.
// Sin sesión: a /login. Falta el código de 6 dígitos: a /cuenta/codigo.
// Falta registrar el dispositivo (producción): a /cuenta/seguridad.
// Con sesión sin ser admin: 404 (no revela el panel).
export const requireAdmin = cache(async (): Promise<Admin> => {
  // Esperar a una petición real antes de revisar la sesión.
  // Con partialPrefetching, Next.js prerenderiza un "App Shell" que sí puede
  // leer cookies; ahí getUser() revisa el vencimiento de la sesión con
  // Date.now(), y Next.js no permite la hora actual durante un prerender.
  // connection() detiene el prerender en este punto: todo lo de abajo corre
  // solo al atender la petición, y nada de la sesión queda en el shell.
  await connection();

  const resultado = await comprobarAdmin(await createClient(), opciones());
  if (resultado.estado === "sin_sesion") redirect("/login?next=/admin");
  if (resultado.estado === "requiere_codigo") redirect("/cuenta/codigo");
  if (resultado.estado === "requiere_registro") redirect("/cuenta/seguridad");
  if (resultado.estado !== "admin") notFound();
  return resultado.admin;
});

// Revisión de admin para SERVER ACTIONS: se llama al inicio de CADA acción,
// antes de leer el formulario. No redirige: devuelve null si no es admin y
// la acción responde "No autorizado." sin tocar nada.
export async function verificarAdmin(): Promise<Admin | null> {
  const resultado = await comprobarAdmin(await createClient(), opciones());
  return resultado.estado === "admin" ? resultado.admin : null;
}

function opciones() {
  return { exigirFactor: exigirFactorMfa(process.env) };
}

export type DispositivoMfa = { nombre: string; creado: string };
export type CuentaSeguridad = {
  email: string | undefined;
  /** Nivel de la sesión: "aal2" si ya escribió el código. */
  nivelActual: string | null;
  /** "aal2" si la cuenta tiene al menos un dispositivo verificado. */
  nivelSiguiente: string | null;
  dispositivos: DispositivoMfa[];
  exigido: boolean;
};

// Para las páginas de /cuenta (verificación en dos pasos): solo pide una
// sesión válida (todavía no se puede exigir aal2 ni is_admin(): justo aquí se
// escribe el código o se registra el dispositivo). No muestra datos del panel.
// Si no se puede leer el nivel o los dispositivos: a /login (falla cerrado).
export async function requireSesionCuenta(volverA: string): Promise<CuentaSeguridad> {
  await connection();
  const supabase = await createClient();
  const login = `/login?next=${encodeURIComponent(volverA)}`;
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect(login);

  const [aal, factores] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  if (aal.error || !aal.data || factores.error || !factores.data) redirect(login);

  return {
    email: data.user.email,
    nivelActual: aal.data.currentLevel ?? null,
    // Desde los factores del servidor (listFactors usa getUser), no la cookie.
    nivelSiguiente: factores.data.totp.length > 0 ? "aal2" : "aal1",
    dispositivos: factores.data.totp.map((f) => ({ nombre: f.friendly_name ?? "Dispositivo", creado: f.created_at })),
    exigido: exigirFactorMfa(process.env),
  };
}
