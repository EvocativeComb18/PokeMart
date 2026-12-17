// POST /admin/fotos/subir: sube UNA foto de un producto. Solo admin.
// Toda la lógica está en src/lib/admin/subida-foto-http.ts (mismo origen,
// admin y tamaño ANTES de leer el cuerpo) y src/lib/admin/fotos-producto.ts
// (formato por los primeros bytes, nombre uuid, updated_at).
// El proxy además manda a /login a quien no tenga sesión (ruta /admin/...).

import { randomUUID } from "node:crypto";
import { verificarAdmin } from "@/lib/auth";
import type { DependenciasFotos } from "@/lib/admin/fotos-producto";
import {
  actualizarFotosProducto,
  borrarArchivoFoto,
  obtenerFotosProducto,
  subirArchivoFoto,
} from "@/lib/admin/productos";
import { manejarSubidaFoto } from "@/lib/admin/subida-foto-http";

const reales: DependenciasFotos = {
  verificarAdmin,
  obtenerProducto: obtenerFotosProducto,
  subirArchivo: subirArchivoFoto,
  borrarArchivo: borrarArchivoFoto,
  actualizarFotos: actualizarFotosProducto,
  nuevoNombre: () => randomUUID(),
};

// Orígenes aceptados: el de la propia petición. Solo en `next dev` se suma
// el host que ve el navegador con http y https: detrás de un túnel
// (trycloudflare) el navegador manda https:// aunque al servidor le llegue
// http://, y desde el celular en la red local llega la IP de la Mac.
function origenesSitio(request: Request): string[] {
  const propio = new URL(request.url).origin;
  if (process.env.NODE_ENV !== "development") return [propio];
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").split(",")[0].trim();
  return /^[A-Za-z0-9.:[\]-]{1,255}$/.test(host) ? [propio, `https://${host}`, `http://${host}`] : [propio];
}

export async function POST(request: Request) {
  const { status, cuerpo } = await manejarSubidaFoto(
    {
      origen: request.headers.get("origin"),
      origenesSitio: origenesSitio(request),
      largo: request.headers.get("content-length"),
      leerFormulario: () => request.formData(),
    },
    reales,
  );
  return Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });
}
