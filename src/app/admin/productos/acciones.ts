"use server";

// Server Action del panel: crear o editar un producto.
//
// ⚠️ Cualquiera puede llamarla con un POST armado a mano, con o sin sesión.
// Por eso guardarProductoCon() revisa PRIMERO que sea admin (verificarAdmin,
// con Supabase Auth + is_admin()), sin confiar en el layout de /admin, y
// después valida todo en el servidor. La base (RLS) vuelve a exigir admin.

import { redirect } from "next/navigation";
import { verificarAdmin } from "@/lib/auth";
import { duplicarProductoCon } from "@/lib/admin/duplicar-producto";
import { guardarProductoCon, type EstadoFormularioProducto } from "@/lib/admin/guardar-producto";
import { actualizarProducto, insertarProducto, obtenerProductoParaDuplicar } from "@/lib/admin/productos";

export async function guardarProducto(
  anterior: EstadoFormularioProducto,
  formData: FormData,
): Promise<EstadoFormularioProducto> {
  const intento = (Number.isInteger(anterior?.intento) ? anterior.intento : 0) + 1;
  const resultado = await guardarProductoCon(
    { verificarAdmin, insertar: insertarProducto, actualizar: actualizarProducto },
    formData,
  );
  if (!resultado.ok) {
    return { intento, error: resultado.error, errores: resultado.errores, valores: resultado.valores };
  }
  // Fuera de cualquier try: redirect() funciona lanzando una señal especial.
  // Creado: a su página de edición para subir las fotos. Editado: a la lista.
  if (resultado.creado) redirect(`/admin/productos/${resultado.id}?aviso=creado`);
  redirect("/admin/productos?aviso=guardado");
}

export type EstadoDuplicar = { error?: string };

// "Duplicar producto": crea un BORRADOR con los mismos datos (sin fotos) y
// abre su página de edición. Admin primero (duplicarProductoCon); RLS vuelve
// a exigir admin al insertar.
export async function duplicarProducto(_anterior: EstadoDuplicar, formData: FormData): Promise<EstadoDuplicar> {
  const resultado = await duplicarProductoCon(
    { verificarAdmin, obtener: obtenerProductoParaDuplicar, insertar: insertarProducto },
    formData,
  );
  if (!resultado.ok) return { error: resultado.error };
  redirect(`/admin/productos/${resultado.id}?aviso=duplicado`);
}
