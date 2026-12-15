// Subir y quitar fotos de un producto desde el panel. Núcleo sin Next ni
// "server-only" para probarlo con dependencias falsas; las Server Actions lo
// llaman con las reales (src/app/admin/productos/fotos-acciones.ts).
//
// Reglas:
// 1. Admin primero (verificarAdmin), antes de leer el formulario.
// 2. Archivo: máximo 4 MB. El formato se decide SOLO por los PRIMEROS BYTES
//    (JPG, PNG, WebP o AVIF). Se IGNORAN la extensión y el tipo que declara
//    el navegador (un WebP llamado foto.jpg es un WebP). Nunca SVG ni nada
//    que no sea imagen. Se sube con el content-type DETECTADO.
// 3. Nombre en el bucket: uuid aleatorio + extensión del formato detectado
//    (uuid.webp). El nombre del archivo del usuario no se usa para nada.
// Si se rechaza un archivo, se registra el motivo SIN datos personales:
// formato detectado, primeros bytes en hexadecimal y tamaño. Nunca el nombre
// del archivo ni su contenido completo.
// 4. La lista de fotos del producto se guarda solo si el producto no cambió
//    desde que se abrió la página (updated_at). Si falla, se borra el
//    archivo recién subido.
// Mensajes fijos; nada del archivo ni de la base se muestra o se registra.

import { esUuid } from "@/lib/carrito/reglas";
import { registrarInfo } from "@/lib/registro";
import { nombreFotoStorage, urlFotoStorage } from "@/lib/fotos";
import type { ResultadoEscritura } from "./guardar-producto";
import type { Admin } from "./guard";
import { LIMITES_PRODUCTO } from "./validar-producto";

// 4 MB: Vercel corta las peticiones a sus funciones en 4.5 MB (el bucket
// acepta hasta 5 MB, pero la foto nunca llegaría completa al servidor).
export const MAX_BYTES_FOTO = 4 * 1024 * 1024;

export type TipoImagen = "jpg" | "png" | "webp" | "avif";

export const CONTENT_TYPE: Record<TipoImagen, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
};

function ascii(b: Uint8Array, desde: number, largo: number): string {
  return String.fromCharCode(...b.subarray(desde, desde + largo));
}

// Formatos conocidos que NO se aceptan, para un mensaje claro (y el registro).
export function detectarFormatoRechazado(b: Uint8Array): "heic" | "gif" | "svg_o_texto" | "pdf" | "desconocido" {
  if (b.length >= 12 && ascii(b, 4, 4) === "ftyp" && /^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(ascii(b, 8, 4))) return "heic";
  if (b.length >= 6 && ascii(b, 0, 3) === "GIF") return "gif";
  if (b.length >= 4 && ascii(b, 0, 4) === "%PDF") return "pdf";
  const inicio = ascii(b, 0, Math.min(b.length, 64)).trimStart().toLowerCase();
  if (inicio.startsWith("<")) return "svg_o_texto";
  return "desconocido";
}

// Primeros 8 bytes en hexadecimal: sirven para diagnosticar el formato.
// No se registran si el archivo parece TEXTO (podría empezar con un nombre).
function primerosBytes(b: Uint8Array): string {
  return Array.from(b.subarray(0, 8), (x) => x.toString(16).padStart(2, "0")).join("");
}
function pareceTexto(b: Uint8Array): boolean {
  const n = Math.min(b.length, 8);
  if (n === 0) return false;
  for (let i = 0; i < n; i++) {
    const x = b[i];
    // Tabulador, saltos de línea, ASCII imprimible o bytes de UTF-8 (acentos).
    if (!(x === 9 || x === 10 || x === 13 || (x >= 32 && x < 127) || x >= 0x80)) return false;
  }
  return true;
}

// Tipo real según los primeros bytes ("firma" del formato), o null.
export function detectarTipoImagen(b: Uint8Array): TipoImagen | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  // AVIF: caja "ftyp" al inicio; la marca principal o una compatible es avif/avis.
  if (b.length >= 16 && ascii(b, 4, 4) === "ftyp") {
    const tam = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
    const fin = Math.min(tam, b.length, 64);
    const marcas = [ascii(b, 8, 4)];
    for (let i = 16; i + 4 <= fin; i += 4) marcas.push(ascii(b, i, 4));
    if (marcas.includes("avif") || marcas.includes("avis")) return "avif";
  }
  return null;
}

export type ProductoFotos = { fotos: string[]; updated_at: string };

export type DependenciasFotos = {
  verificarAdmin: () => Promise<Admin | null>;
  obtenerProducto: (id: string) => Promise<ProductoFotos | null>;
  subirArchivo: (nombre: string, bytes: Uint8Array, contentType: string) => Promise<boolean>;
  borrarArchivo: (nombre: string) => Promise<void>;
  actualizarFotos: (id: string, fotos: string[], actualizadoEn: string) => Promise<ResultadoEscritura>;
  nuevoNombre: () => string;
};

export type ResultadoFotos = { ok: true } | { ok: false; error: string };

const MENSAJES = {
  no_autorizado: "No autorizado.",
  datos: "No pudimos leer la solicitud. Recarga la página.",
  sin_archivo: "Elige una foto.",
  grande: "La foto pesa más de 4 MB. Formatos aceptados: JPG, PNG, WebP o AVIF (máximo 4 MB).",
  tipo: "Ese archivo no es una imagen aceptada. Formatos aceptados: JPG, PNG, WebP o AVIF (máximo 4 MB).",
  heic: "Las fotos HEIC (iPhone) no se aceptan. Expórtala como JPG (o activa \"Más compatible\" en la cámara) y súbela de nuevo. Formatos aceptados: JPG, PNG, WebP o AVIF.",
  limite: `Máximo ${LIMITES_PRODUCTO.fotos} fotos por producto.`,
  no_existe: "Ese producto ya no existe.",
  cambio: "El producto cambió mientras lo editabas. Recarga la página y vuelve a intentar.",
  no_esta: "Esa foto ya no está en el producto. Recarga la página.",
  error: "No pudimos guardar la foto. Intenta de nuevo en un momento.",
} as const;

const FECHA = /^[0-9T:. +Z-]{10,40}$/;

function leerIdYFecha(formData: FormData): { id: string; actualizadoEn: string } | null {
  const id = formData.get("id");
  const fecha = formData.get("actualizado_en");
  if (typeof id !== "string" || typeof fecha !== "string") return null;
  const idMin = id.toLowerCase();
  return esUuid(idMin) && FECHA.test(fecha) ? { id: idMin, actualizadoEn: fecha } : null;
}

export async function subirFotoCon(deps: DependenciasFotos, formData: FormData): Promise<ResultadoFotos> {
  const admin = await deps.verificarAdmin().catch(() => null);
  if (!admin) return { ok: false, error: MENSAJES.no_autorizado };

  const ids = leerIdYFecha(formData);
  if (!ids) return { ok: false, error: MENSAJES.datos };

  const archivo = formData.get("foto");
  if (!archivo || typeof archivo === "string" || archivo.size === 0) return { ok: false, error: MENSAJES.sin_archivo };
  if (archivo.size > MAX_BYTES_FOTO) {
    registrarInfo("admin/fotos/rechazada", { motivo: "grande", bytes_total: archivo.size, producto: ids.id });
    return { ok: false, error: MENSAJES.grande };
  }

  // Solo los primeros bytes deciden. La extensión y archivo.type se ignoran.
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  if (bytes.length > MAX_BYTES_FOTO) return { ok: false, error: MENSAJES.grande };
  const real = detectarTipoImagen(bytes);
  if (!real) {
    const formato = detectarFormatoRechazado(bytes);
    registrarInfo("admin/fotos/rechazada", {
      motivo: "formato",
      formato,
      primeros_bytes: pareceTexto(bytes) ? "texto_omitido" : primerosBytes(bytes),
      bytes_total: bytes.length,
      producto: ids.id,
    });
    return { ok: false, error: formato === "heic" ? MENSAJES.heic : MENSAJES.tipo };
  }

  const producto = await deps.obtenerProducto(ids.id).catch(() => undefined);
  if (producto === undefined) return { ok: false, error: MENSAJES.error };
  if (producto === null) return { ok: false, error: MENSAJES.no_existe };
  if (producto.updated_at !== ids.actualizadoEn) return { ok: false, error: MENSAJES.cambio };
  if (producto.fotos.length >= LIMITES_PRODUCTO.fotos) return { ok: false, error: MENSAJES.limite };

  const nombre = `${deps.nuevoNombre()}.${real}`;
  const url = urlFotoStorage(nombre);
  if (!url) return { ok: false, error: MENSAJES.error };

  if (!(await deps.subirArchivo(nombre, bytes, CONTENT_TYPE[real]).catch(() => false))) {
    return { ok: false, error: MENSAJES.error };
  }
  const guardado = await deps
    .actualizarFotos(ids.id, [...producto.fotos, url], ids.actualizadoEn)
    .catch((): ResultadoEscritura => ({ ok: false, motivo: "error" }));
  if (!guardado.ok) {
    // Se borra el archivo recién subido SOLO si de verdad no quedó en el
    // producto (si la base guardó pero la respuesta se perdió, no se borra).
    const ahora = await deps.obtenerProducto(ids.id).catch(() => undefined);
    if (ahora !== undefined && !(ahora?.fotos ?? []).includes(url)) {
      await deps.borrarArchivo(nombre).catch(() => {});
    }
    return {
      ok: false,
      error:
        guardado.motivo === "cambio_concurrente"
          ? MENSAJES.cambio
          : guardado.motivo === "no_autorizado"
            ? MENSAJES.no_autorizado
            : MENSAJES.error,
    };
  }
  return { ok: true };
}

export async function quitarFotoCon(deps: DependenciasFotos, formData: FormData): Promise<ResultadoFotos> {
  const admin = await deps.verificarAdmin().catch(() => null);
  if (!admin) return { ok: false, error: MENSAJES.no_autorizado };

  const ids = leerIdYFecha(formData);
  const foto = formData.get("foto");
  if (!ids || typeof foto !== "string" || foto.length > 2048) return { ok: false, error: MENSAJES.datos };

  const producto = await deps.obtenerProducto(ids.id).catch(() => undefined);
  if (producto === undefined) return { ok: false, error: MENSAJES.error };
  if (producto === null) return { ok: false, error: MENSAJES.no_existe };
  if (producto.updated_at !== ids.actualizadoEn) return { ok: false, error: MENSAJES.cambio };
  if (!producto.fotos.includes(foto)) return { ok: false, error: MENSAJES.no_esta };

  const guardado = await deps
    .actualizarFotos(ids.id, producto.fotos.filter((f) => f !== foto), ids.actualizadoEn)
    .catch((): ResultadoEscritura => ({ ok: false, motivo: "error" }));
  if (!guardado.ok) {
    return { ok: false, error: guardado.motivo === "cambio_concurrente" ? MENSAJES.cambio : MENSAJES.error };
  }
  // Solo se borra del bucket si era una foto de Storage (nombre uuid válido).
  const nombre = nombreFotoStorage(foto);
  if (nombre) await deps.borrarArchivo(nombre).catch(() => {});
  return { ok: true };
}
