"use server";

import { redirect } from "next/navigation";
import { MARCA } from "@/config/marca";
import {
  confirmarRegistroCon,
  iniciarRegistroCon,
  verificarCodigoCon,
  type DependenciasMfa,
  type RegistroIniciado,
} from "@/lib/admin/mfa";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";

// Acciones de la verificación en dos pasos. La lógica está en
// src/lib/admin/mfa.ts; aquí solo se conecta con Supabase Auth. Nunca se
// registra el código, el secreto ni el error de Supabase.

export type EstadoMfa = { error?: string };

async function dependencias(): Promise<DependenciasMfa> {
  const supabase = await createClient();
  return {
    haySesion: async () => {
      const { data, error } = await supabase.auth.getUser();
      return !error && !!data.user;
    },
    nivel: async () => {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      return error || !data ? null : { currentLevel: data.currentLevel ?? null, nextLevel: data.nextLevel ?? null };
    },
    factoresVerificados: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error || !data) throw new Error("factores");
      return data.totp.map((f) => ({ id: f.id }));
    },
    factoresSinVerificar: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error || !data) throw new Error("factores");
      return data.all.filter((f) => f.factor_type === "totp" && f.status === "unverified").map((f) => ({ id: f.id }));
    },
    verificar: async (factorId, codigo) => {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codigo });
      return !error;
    },
    registrar: async (nombre) => {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: nombre, issuer: MARCA.nombre });
      if (error || !data) return null;
      return { id: data.id, qr: data.totp.qr_code, secreto: data.totp.secret };
    },
    quitar: async (factorId) => {
      await supabase.auth.mfa.unenroll({ factorId });
    },
    limitar: async () => {
      const r = await limitar("login");
      return r.permitido ? null : mensajeLimite(r);
    },
    ahora: () => new Date(),
  };
}

/** Código de 6 dígitos después de la contraseña. */
export async function verificarCodigo(_prev: EstadoMfa, formData: FormData): Promise<EstadoMfa> {
  const r = await verificarCodigoCon(await dependencias(), formData);
  if (!r.ok) return { error: r.error };
  redirect(safeRedirectPath(formData.get("next")));
}

/** Paso 1 del registro: crea el factor y devuelve el QR y la clave. */
export async function iniciarRegistro(): Promise<RegistroIniciado> {
  return iniciarRegistroCon(await dependencias());
}

/** Paso 2 del registro: el primer código confirma el dispositivo y sube la sesión a aal2. */
export async function confirmarRegistro(_prev: EstadoMfa, formData: FormData): Promise<EstadoMfa> {
  const r = await confirmarRegistroCon(await dependencias(), formData);
  if (!r.ok) return { error: r.error };
  redirect("/cuenta/seguridad?listo=1");
}
