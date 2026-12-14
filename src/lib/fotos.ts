// Reglas de las fotos de productos (las usan el catálogo y el panel).
//
// Se aceptan DOS formas y nada más:
// 1. Fotos locales dentro de public/productos/ (las de antes del panel):
//    "/productos/archivo.jpg" (sin "..", sin URLs externas).
// 2. Fotos subidas desde el panel a Supabase Storage (bucket "productos"):
//    "<NEXT_PUBLIC_SUPABASE_URL>/storage/v1/object/public/productos/<uuid>.<ext>".
//    El nombre SIEMPRE es un uuid aleatorio que pone el servidor (nunca el
//    nombre del archivo del usuario).
// Cualquier otra cosa se ignora (el catálogo muestra el dibujo de respaldo).
// images.remotePatterns en next.config.ts permite solo esa misma ruta.

const FOTO_LOCAL = /^\/productos\/(?!.*\.\.)[a-z0-9][a-z0-9._/-]*\.(jpe?g|png|webp|avif)$/i;
const NOMBRE_STORAGE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp|avif)$/;
export const RUTA_STORAGE_FOTOS = "/storage/v1/object/public/productos/";

export function esFotoLocal(ruta: string): boolean {
  return FOTO_LOCAL.test(ruta);
}

// Origen del proyecto de Supabase (https://<ref>.supabase.co), o null.
function origenSupabase(): string | null {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

// Nombre del archivo en el bucket si la URL es una foto de Storage válida.
export function nombreFotoStorage(ruta: string, origen = origenSupabase()): string | null {
  if (!origen || !ruta.startsWith(origen + RUTA_STORAGE_FOTOS)) return null;
  const nombre = ruta.slice((origen + RUTA_STORAGE_FOTOS).length);
  return NOMBRE_STORAGE.test(nombre) ? nombre : null;
}

export function urlFotoStorage(nombre: string, origen = origenSupabase()): string | null {
  return origen && NOMBRE_STORAGE.test(nombre) ? origen + RUTA_STORAGE_FOTOS + nombre : null;
}

export function esFotoValida(ruta: string): boolean {
  return esFotoLocal(ruta) || nombreFotoStorage(ruta) !== null;
}
