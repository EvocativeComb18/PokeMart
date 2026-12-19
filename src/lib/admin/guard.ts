// ¿Quién hace la petición? Sin "server-only" para poder probarla con un
// cliente falso; en la app solo la usa src/lib/auth.ts (servidor).
//
// - Sin sesión válida (o si Supabase Auth falla): "sin_sesion".
// - Verificación en dos pasos (src/lib/admin/mfa.ts), ANTES de is_admin()
//   (con la migración 0015, is_admin() responde false en una sesión aal1):
//   - la cuenta tiene un dispositivo y la sesión no escribió el código:
//     "requiere_codigo";
//   - la cuenta no tiene dispositivo y se exige (producción): "requiere_registro";
//   - no se pudo leer el nivel de la sesión: "no_admin" (falla cerrado).
// - Con sesión pero is_admin() no devuelve exactamente true (o falla):
//   "no_admin". Ante cualquier duda, NO es admin.
// - Solo con is_admin() === true: "admin".

import { decidirMfa, type NivelAal } from "@/lib/admin/mfa";

export type Admin = { id: string; email: string | undefined };
type UsuarioAuth = { id: string; email?: string; factors?: { status?: string }[] | null };

/** ¿La cuenta tiene un dispositivo verificado? Con el usuario que devuelve
 *  getUser() (lo confirma el servidor de Auth), NO con la cookie: la cookie
 *  guarda una copia del usuario sin firma y se podría editar. */
export function tieneDispositivo(usuario: UsuarioAuth): boolean {
  return Array.isArray(usuario.factors) && usuario.factors.some((f) => f?.status === "verified");
}

export type ClienteAuth = {
  auth: {
    getUser(): Promise<{ data: { user: UsuarioAuth | null }; error?: unknown }>;
    mfa: {
      getAuthenticatorAssuranceLevel(): Promise<{ data: NivelAal | null; error?: unknown }>;
    };
  };
  rpc(funcion: "is_admin"): PromiseLike<{ data: unknown; error: unknown }>;
};

export type ResultadoAdmin =
  | { estado: "sin_sesion" }
  | { estado: "requiere_codigo" }
  | { estado: "requiere_registro" }
  | { estado: "no_admin" }
  | { estado: "admin"; admin: Admin };

export type OpcionesAdmin = {
  /** true en producción: sin dispositivo registrado no se entra al panel. */
  exigirFactor: boolean;
};

export async function comprobarAdmin(cliente: ClienteAuth, opciones: OpcionesAdmin): Promise<ResultadoAdmin> {
  let usuario: UsuarioAuth | null = null;
  try {
    // getUser() confirma el token con el servidor de Supabase Auth
    // (no confía solo en lo que dice la cookie).
    const { data, error } = await cliente.auth.getUser();
    if (!error) usuario = data.user;
  } catch {
    usuario = null;
  }
  if (!usuario || typeof usuario.id !== "string") return { estado: "sin_sesion" };

  let nivel: NivelAal | null = null;
  try {
    const { data, error } = await cliente.auth.mfa.getAuthenticatorAssuranceLevel();
    // Solo currentLevel (sale del token firmado). nextLevel se calcula con
    // los factores del servidor, no con el de la cookie.
    if (!error && data?.currentLevel) {
      nivel = { currentLevel: data.currentLevel, nextLevel: tieneDispositivo(usuario) ? "aal2" : "aal1" };
    }
  } catch {
    nivel = null;
  }
  const mfa = decidirMfa(nivel, opciones.exigirFactor === true);
  if (mfa === "error") return { estado: "no_admin" };
  if (mfa === "requiere_codigo") return { estado: "requiere_codigo" };
  if (mfa === "requiere_registro") return { estado: "requiere_registro" };

  try {
    const { data, error } = await cliente.rpc("is_admin");
    if (error || data !== true) {
      // Con la 0015, is_admin() responde false a una sesión aal1. Si la
      // cuenta no tiene dispositivo, se manda a registrarlo (en vez de un 404
      // sin pista). Solo hay cuentas de admin (registro público apagado).
      return !error && nivel?.currentLevel === "aal1" && !tieneDispositivo(usuario)
        ? { estado: "requiere_registro" }
        : { estado: "no_admin" };
    }
  } catch {
    return { estado: "no_admin" };
  }
  return { estado: "admin", admin: { id: usuario.id, email: usuario.email } };
}

/** ¿Se exige la verificación en dos pasos? Siempre en Vercel (producción y
 *  vistas previas, que son públicas); en local solo con ADMIN_EXIGIR_MFA=1. */
export function exigirFactorMfa(entorno: Record<string, string | undefined>): boolean {
  return entorno.VERCEL_ENV === "production" || entorno.VERCEL_ENV === "preview" || entorno.ADMIN_EXIGIR_MFA === "1";
}
