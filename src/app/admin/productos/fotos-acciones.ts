"use server";

// Server Action de fotos del panel: quitar.
// SUBIR ya no es una Server Action: va por el Route Handler solo para admin
// POST /admin/fotos/subir (src/app/admin/fotos/subir/route.ts), para que las
// Server Actions públicas tengan un límite de tamaño chico (next.config.ts).
// ⚠️ Cualquiera puede llamar esta acción con un POST armado a mano:
// quitarFotoCon revisa PRIMERO verificarAdmin(), y Storage (políticas de
// 0008) y RLS vuelven a exigir admin.

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { verificarAdmin } from "@/lib/auth";
import { quitarFotoCon, type DependenciasFotos } from "@/lib/admin/fotos-producto";
import { actualizarFotosProducto, borrarArchivoFoto, obtenerFotosProducto } from "@/lib/admin/productos";
import { esUuid } from "@/lib/carrito/reglas";

export type EstadoFotos = { error?: string };

const reales: DependenciasFotos = {
  verificarAdmin,
  obtenerProducto: obtenerFotosProducto,
  // Quitar nunca sube archivos.
  subirArchivo: async () => false,
  borrarArchivo: borrarArchivoFoto,
  actualizarFotos: actualizarFotosProducto,
  nuevoNombre: () => randomUUID(),
};

function idSeguro(formData: FormData): string | null {
  const id = formData.get("id");
  return typeof id === "string" && esUuid(id.toLowerCase()) ? id.toLowerCase() : null;
}

export async function quitarFoto(_anterior: EstadoFotos, formData: FormData): Promise<EstadoFotos> {
  const resultado = await quitarFotoCon(reales, formData);
  if (!resultado.ok) return { error: resultado.error };
  redirect(`/admin/productos/${idSeguro(formData)}?aviso=foto_quitada`);
}
