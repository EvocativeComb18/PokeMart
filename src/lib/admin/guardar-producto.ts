// Núcleo de "Guardar producto" del panel. Sin "server-only" ni Next para
// poder probarlo con dependencias falsas; la Server Action lo llama con las
// reales (src/app/admin/productos/acciones.ts).
//
// Orden obligatorio:
// 1. ¿Es admin? Si no, "No autorizado." y NO se lee ni se escribe nada.
// 2. Validar en el servidor (mismas reglas que la base).
// 3. Crear o editar con la SESIÓN del admin (RLS de 0002 vuelve a exigir
//    is_admin()). Al editar, solo si el producto no cambió desde que se abrió
//    el formulario (updated_at), para no pisar un descuento de stock.
// Los mensajes son fijos: nunca se muestra el error de la base.

import { esUuid } from "@/lib/carrito/reglas";
import type { Admin } from "./guard";
import {
  validarProducto,
  type CampoProducto,
  type DatosProducto,
  type ValoresProducto,
} from "./validar-producto";

export type ResultadoEscritura =
  | { ok: true; id: string }
  | {
      ok: false;
      motivo: "slug_repetido" | "invalido" | "no_autorizado" | "cambio_concurrente" | "no_existe" | "error";
    };

export type DependenciasGuardar = {
  verificarAdmin: () => Promise<Admin | null>;
  insertar: (datos: DatosProducto) => Promise<ResultadoEscritura>;
  actualizar: (id: string, datos: DatosProducto, actualizadoEn: string) => Promise<ResultadoEscritura>;
};

export type EstadoFormularioProducto = {
  intento: number;
  error?: string;
  errores?: Partial<Record<CampoProducto, string>>;
  valores?: ValoresProducto;
};

export type ResultadoGuardar =
  | { ok: true; id: string; creado: boolean }
  | ({ ok: false } & Omit<EstadoFormularioProducto, "intento">);

const MENSAJES = {
  no_autorizado: "No autorizado.",
  slug_repetido: "Ya existe un producto con ese slug. Usa otro.",
  invalido: "Revisa los datos: la base los rechazó.",
  cambio_concurrente:
    "El producto cambió mientras lo editabas (por ejemplo, se vendió una pieza). Recarga la página y vuelve a intentar.",
  no_existe: "Ese producto ya no existe.",
  error: "No pudimos guardar. Intenta de nuevo en un momento.",
} as const;

// Fecha ISO de Postgres (updated_at): solo dígitos, guiones, dos puntos,
// punto, T, espacio, + y Z.
const FECHA = /^[0-9T:. +Z-]{10,40}$/;

export async function guardarProductoCon(
  deps: DependenciasGuardar,
  formData: FormData,
): Promise<ResultadoGuardar> {
  // 1. Admin primero, antes de leer cualquier campo.
  const admin = await deps.verificarAdmin().catch(() => null);
  if (!admin) return { ok: false, error: MENSAJES.no_autorizado };

  const entrada: Record<string, unknown> = {};
  for (const campo of ["nombre", "slug", "tipo", "edicion", "rareza", "estado", "idioma", "precio", "cantidad", "descripcion", "fotos", "publicado"]) {
    const v = formData.get(campo);
    entrada[campo] = typeof v === "string" ? v : undefined;
  }
  const idTexto = formData.get("id");
  const actualizadoEn = formData.get("actualizado_en");

  // 2. Validar.
  const validado = validarProducto(entrada);
  if (!validado.ok) {
    return { ok: false, error: "Revisa los datos marcados.", errores: validado.errores, valores: validado.valores };
  }

  // 3. Crear o editar.
  let resultado: ResultadoEscritura;
  if (idTexto === null || idTexto === "") {
    resultado = await deps.insertar(validado.datos);
  } else {
    const id = typeof idTexto === "string" ? idTexto.toLowerCase() : "";
    if (!esUuid(id) || typeof actualizadoEn !== "string" || !FECHA.test(actualizadoEn)) {
      return { ok: false, error: MENSAJES.error, valores: validado.valores };
    }
    resultado = await deps.actualizar(id, validado.datos, actualizadoEn);
  }

  if (resultado.ok) return { ok: true, id: resultado.id, creado: idTexto === null || idTexto === "" };
  return {
    ok: false,
    error: MENSAJES[resultado.motivo],
    errores: resultado.motivo === "slug_repetido" ? { slug: MENSAJES.slug_repetido } : undefined,
    valores: validado.valores,
  };
}
