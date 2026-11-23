// Devuelve una ruta interna segura (ej. "/admin/cartas?x=1").
// Cualquier otra cosa (URL externa, "//otro.com", "/\otro.com", "javascript:")
// se reemplaza por el valor por defecto.
export function safeRedirectPath(value: unknown, fallback = "/admin"): string {
  if (typeof value !== "string" || !value.startsWith("/")) return fallback;

  const base = "http://interno.local";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;

  const path = url.pathname + url.search + url.hash;
  // Evita rutas que el navegador leería como dominio externo ("//otro.com").
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback;
  return path;
}
