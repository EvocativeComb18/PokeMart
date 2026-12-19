"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { tieneDispositivo } from "@/lib/admin/guard";

export type LoginState = { error?: string };

export async function login(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  // Límite por IP (cubeta login): falla cerrado en producción.
  const limite = await limitar("login");
  if (!limite.permitido) return { error: mensajeLimite(limite) };

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  // Se valida en el servidor: solo rutas internas.
  const next = safeRedirectPath(formData.get("next"));

  if (!email || !password) {
    return { error: "Escribe tu correo y contraseña." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "Correo o contraseña incorrectos." };
  }

  // Si la cuenta tiene verificación en dos pasos, primero el código. Los
  // factores salen de la respuesta del servidor de Auth (no de la cookie).
  // Si algo falla, se sigue a `next`: requireAdmin vuelve a revisarlo.
  const pedirCodigo = !!data?.user && tieneDispositivo(data.user);
  if (pedirCodigo) redirect(`/cuenta/codigo?next=${encodeURIComponent(next)}`);
  redirect(next);
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
