// Regla de las fotos de productos (la usan el catálogo y el panel de admin).
//
// Solo se aceptan fotos locales dentro de public/productos/ con extensión de
// imagen (sin "..", sin URLs externas). Las fotos de Supabase Storage se
// habilitan en la etapa B del panel (requiere images.remotePatterns, ver
// PLAN-ADMIN.md).
const FOTO_LOCAL = /^\/productos\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*\.(jpe?g|png|webp|avif)$/i;

export function esFotoLocal(ruta: string): boolean {
  return FOTO_LOCAL.test(ruta);
}
