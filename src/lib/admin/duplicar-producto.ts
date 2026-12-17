// "Duplicar producto" del panel: crea un BORRADOR con los mismos datos.
// Núcleo sin Next ni "server-only" (pruebas/admin/prueba-panel-productos.ts);
// la Server Action lo llama con las dependencias reales.
//
// Reglas:
// 1. Admin primero (verificarAdmin), antes de leer el formulario.
// 2. El id debe ser un uuid; el producto se lee con la sesión del admin (RLS).
// 3. La copia:
//    - nombre: "<nombre> (copia)" (recortado a 120 caracteres);
//    - slug: "<slug>-copia"; si ya existe, "-copia-2", "-copia-3"… (hasta 9);
//    - mismos tipo, edición, rareza, estado, idioma, precio, piezas y
//      descripción;
//    - SIEMPRE borrador (activa = false): no se vende hasta que Javi la revise
//      y la publique;
//    - SIN fotos: si dos productos compartieran el mismo archivo del bucket,
//      "Quitar foto" en uno borraría la foto del otro.
// 4. Se guarda con la sesión del admin (RLS de 0002 vuelve a exigir admin).
// Mensajes fijos; nada de la base se muestra ni se registra.

import { esUuid } from "@/lib/carrito/reglas";
import type { ResultadoEscritura } from "./guardar-producto";
import type { Admin } from "./guard";
import { LIMITES_PRODUCTO, type DatosProducto } from "./validar-producto";

export type ProductoOrigen = {
  slug: string;
  tipo: DatosProducto["tipo"];
  nombre: string;
  edicion: string;
  rareza: string | null;
  estado: string;
  idioma: string;
  precio_centavos: number;
  cantidad: number;
  descripcion: string;
};

export type DependenciasDuplicar = {
  verificarAdmin: () => Promise<Admin | null>;
  obtener: (id: string) => Promise<ProductoOrigen | null>;
  insertar: (datos: DatosProducto) => Promise<ResultadoEscritura>;
};

export type ResultadoDuplicar = { ok: true; id: string } | { ok: false; error: string };

const MENSAJES = {
  no_autorizado: "No autorizado.",
  datos: "No pudimos leer la solicitud. Recarga la página.",
  no_existe: "Ese producto ya no existe.",
  slug: "No encontramos un slug libre para la copia. Cambia el slug del original o crea el producto a mano.",
  error: "No pudimos duplicar el producto. Intenta de nuevo en un momento.",
} as const;

const SUFIJO_NOMBRE = " (copia)";
const MAX_INTENTOS_SLUG = 9;

export function nombreCopia(nombre: string): string {
  return nombre.slice(0, LIMITES_PRODUCTO.nombre - SUFIJO_NOMBRE.length).trimEnd() + SUFIJO_NOMBRE;
}

/** "-copia" en el intento 1; "-copia-2", "-copia-3"… después. Siempre un slug válido de 120 o menos. */
export function slugCopia(slug: string, intento: number): string {
  const sufijo = intento <= 1 ? "-copia" : `-copia-${intento}`;
  const base = slug.slice(0, LIMITES_PRODUCTO.slug - sufijo.length).replace(/-+$/, "");
  return `${base}${sufijo}`;
}

export async function duplicarProductoCon(deps: DependenciasDuplicar, formData: FormData): Promise<ResultadoDuplicar> {
  const admin = await deps.verificarAdmin().catch(() => null);
  if (!admin) return { ok: false, error: MENSAJES.no_autorizado };

  const idCrudo = formData.get("id");
  const id = typeof idCrudo === "string" ? idCrudo.toLowerCase() : "";
  if (!esUuid(id)) return { ok: false, error: MENSAJES.datos };

  const origen = await deps.obtener(id).catch(() => undefined);
  if (origen === undefined) return { ok: false, error: MENSAJES.error };
  if (origen === null) return { ok: false, error: MENSAJES.no_existe };

  const base: Omit<DatosProducto, "slug"> = {
    tipo: origen.tipo,
    nombre: nombreCopia(origen.nombre),
    edicion: origen.edicion,
    rareza: origen.rareza,
    estado: origen.estado,
    idioma: origen.idioma,
    precio_centavos: origen.precio_centavos,
    cantidad: origen.cantidad,
    descripcion: origen.descripcion,
    activa: false,
  };

  for (let intento = 1; intento <= MAX_INTENTOS_SLUG; intento++) {
    const r = await deps
      .insertar({ ...base, slug: slugCopia(origen.slug, intento) })
      .catch((): ResultadoEscritura => ({ ok: false, motivo: "error" }));
    if (r.ok) return { ok: true, id: r.id };
    if (r.motivo === "slug_repetido") continue;
    return { ok: false, error: r.motivo === "no_autorizado" ? MENSAJES.no_autorizado : MENSAJES.error };
  }
  return { ok: false, error: MENSAJES.slug };
}
