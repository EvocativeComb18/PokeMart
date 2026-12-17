// Subida de fotos por HTTP (Route Handler POST /admin/fotos/subir), solo
// admin. Núcleo sin Next ni "server-only" para probarlo con dependencias
// falsas (pruebas/admin/prueba-subida-foto.ts).
//
// Por qué un Route Handler y no una Server Action (auditoría, hallazgo B4):
// el límite de tamaño de las Server Actions (bodySizeLimit) es UNO para
// todas, también las públicas (checkout, carrito). Para subir fotos había que
// subirlo a 4.5 MB para todo el sitio. Ahora solo esta ruta acepta archivos
// grandes, y las Server Actions vuelven a un límite chico.
//
// Orden de las revisiones (todas ANTES de leer el cuerpo):
// 1. Mismo origen: la cabecera Origin debe ser la del propio sitio. Las
//    Server Actions lo revisan solas; un Route Handler no, así que se hace
//    aquí (evita que otra página haga que el navegador del admin suba algo).
// 2. Admin (verificarAdmin con la sesión de las cookies).
// 3. Tamaño declarado (Content-Length): obligatorio y de máximo 4 MB de foto
//    más 64 KB del resto del formulario. Sin Content-Length se rechaza.
// Después, subirFotoCon hace lo de siempre: formato por los primeros bytes,
// nombre uuid, máximo de fotos, updated_at y limpieza si falla.

import { MAX_BYTES_FOTO, subirFotoCon, type DependenciasFotos } from "./fotos-producto";
import type { Admin } from "./guard";

export const MAX_BYTES_PETICION_FOTO = MAX_BYTES_FOTO + 64 * 1024;

export type PeticionFoto = {
  origen: string | null; // cabecera Origin
  /** Orígenes del propio sitio (protocolo + host). En producción, uno solo. */
  origenesSitio: string[];
  largo: string | null; // cabecera Content-Length
  leerFormulario: () => Promise<FormData>;
};

export type RespuestaFoto = { status: number; cuerpo: { ok: true; destino: string } | { ok: false; error: string } };

const ERRORES = {
  origen: "Solicitud rechazada. Abre el panel desde la tienda y vuelve a intentar.",
  no_autorizado: "No autorizado.",
  grande: "La foto pesa más de 4 MB. Formatos aceptados: JPG, PNG, WebP o AVIF (máximo 4 MB).",
  datos: "No pudimos leer la solicitud. Recarga la página.",
} as const;

export async function manejarSubidaFoto(
  peticion: PeticionFoto,
  deps: DependenciasFotos,
): Promise<RespuestaFoto> {
  // 1. Mismo origen.
  if (!peticion.origen || !peticion.origenesSitio.includes(peticion.origen)) {
    return { status: 403, cuerpo: { ok: false, error: ERRORES.origen } };
  }

  // 2. Admin, antes de leer el cuerpo.
  const admin: Admin | null = await deps.verificarAdmin().catch(() => null);
  if (!admin) return { status: 401, cuerpo: { ok: false, error: ERRORES.no_autorizado } };

  // 3. Tamaño declarado.
  const largo = peticion.largo !== null && /^\d{1,12}$/.test(peticion.largo) ? Number(peticion.largo) : NaN;
  if (!Number.isFinite(largo)) return { status: 411, cuerpo: { ok: false, error: ERRORES.datos } };
  if (largo > MAX_BYTES_PETICION_FOTO) return { status: 413, cuerpo: { ok: false, error: ERRORES.grande } };

  let formulario: FormData;
  try {
    formulario = await peticion.leerFormulario();
  } catch {
    return { status: 400, cuerpo: { ok: false, error: ERRORES.datos } };
  }

  // subirFotoCon vuelve a revisar admin; se reusa el resultado de arriba
  // para no consultar la sesión dos veces.
  const resultado = await subirFotoCon({ ...deps, verificarAdmin: async () => admin }, formulario);
  if (!resultado.ok) return { status: 400, cuerpo: { ok: false, error: resultado.error } };

  const id = String(formulario.get("id") ?? "").toLowerCase();
  return { status: 200, cuerpo: { ok: true, destino: `/admin/productos/${id}?aviso=foto_subida` } };
}
