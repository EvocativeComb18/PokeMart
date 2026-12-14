"use server";

// Server Actions de fotos del panel: subir y quitar.
// ⚠️ Cualquiera puede llamarlas con un POST armado a mano: subirFotoCon y
// quitarFotoCon revisan PRIMERO verificarAdmin(), y Storage (políticas de
// 0008) y RLS vuelven a exigir admin.

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { verificarAdmin } from "@/lib/auth";
import { quitarFotoCon, subirFotoCon, type DependenciasFotos } from "@/lib/admin/fotos-producto";
import {
  actualizarFotosProducto,
  borrarArchivoFoto,
  obtenerFotosProducto,
  subirArchivoFoto,
} from "@/lib/admin/productos";
import { esUuid } from "@/lib/carrito/reglas";

export type EstadoFotos = { error?: string };

const reales: DependenciasFotos = {
  verificarAdmin,
  obtenerProducto: obtenerFotosProducto,
  subirArchivo: subirArchivoFoto,
  borrarArchivo: borrarArchivoFoto,
  actualizarFotos: actualizarFotosProducto,
  nuevoNombre: () => randomUUID(),
};

function idSeguro(formData: FormData): string | null {
  const id = formData.get("id");
  return typeof id === "string" && esUuid(id.toLowerCase()) ? id.toLowerCase() : null;
}

export async function subirFoto(_anterior: EstadoFotos, formData: FormData): Promise<EstadoFotos> {
  const resultado = await subirFotoCon(reales, formData);
  if (!resultado.ok) return { error: resultado.error };
  // Recarga la página: el formulario recibe el updated_at nuevo.
  redirect(`/admin/productos/${idSeguro(formData)}?aviso=foto_subida`);
}

export async function quitarFoto(_anterior: EstadoFotos, formData: FormData): Promise<EstadoFotos> {
  const resultado = await quitarFotoCon(reales, formData);
  if (!resultado.ok) return { error: resultado.error };
  redirect(`/admin/productos/${idSeguro(formData)}?aviso=foto_quitada`);
}
