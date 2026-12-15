"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { safeRedirectPath } from "@/lib/safe-redirect";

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
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    return { error: "Correo o contraseña incorrectos." };
  }

  redirect(next);
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
