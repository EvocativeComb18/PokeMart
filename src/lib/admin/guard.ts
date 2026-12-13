// ¿Quién hace la petición? Sin "server-only" para poder probarla con un
// cliente falso; en la app solo la usa src/lib/auth.ts (servidor).
//
// - Sin sesión válida (o si Supabase Auth falla): "sin_sesion".
// - Con sesión pero is_admin() no devuelve exactamente true (o falla):
//   "no_admin". Ante cualquier duda, NO es admin.
// - Solo con is_admin() === true: "admin".

export type Admin = { id: string; email: string | undefined };

export type ClienteAuth = {
  auth: {
    getUser(): Promise<{ data: { user: { id: string; email?: string } | null }; error?: unknown }>;
  };
  rpc(funcion: "is_admin"): PromiseLike<{ data: unknown; error: unknown }>;
};

export type ResultadoAdmin =
  | { estado: "sin_sesion" }
  | { estado: "no_admin" }
  | { estado: "admin"; admin: Admin };

export async function comprobarAdmin(cliente: ClienteAuth): Promise<ResultadoAdmin> {
  let usuario: { id: string; email?: string } | null = null;
  try {
    // getUser() confirma el token con el servidor de Supabase Auth
    // (no confía solo en lo que dice la cookie).
    const { data, error } = await cliente.auth.getUser();
    if (!error) usuario = data.user;
  } catch {
    usuario = null;
  }
  if (!usuario || typeof usuario.id !== "string") return { estado: "sin_sesion" };

  try {
    const { data, error } = await cliente.rpc("is_admin");
    if (error || data !== true) return { estado: "no_admin" };
  } catch {
    return { estado: "no_admin" };
  }
  return { estado: "admin", admin: { id: usuario.id, email: usuario.email } };
}
