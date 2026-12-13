// Validación del formulario de producto del panel de admin.
// Corre en el SERVIDOR (la Server Action). Sin "server-only" para poder
// probarla con datos falsos.
//
// Las reglas son las mismas que los CHECK de supabase/migrations/0002_productos.sql.
// Si cambia una, cambiar la otra. La base vuelve a revisar todo al guardar.

import { normalizarBusqueda } from "@/lib/catalogo/busqueda";
import { esSlugValido } from "@/lib/catalogo/filtros";
import { pesosACentavos } from "@/lib/dinero";
import { esFotoLocal } from "@/lib/fotos";
import { ESTADOS, ESTADO_SELLADO, IDIOMAS, TIPOS, type Tipo } from "@/types/producto";

export const CAMPOS_PRODUCTO = [
  "nombre",
  "slug",
  "tipo",
  "edicion",
  "rareza",
  "estado",
  "idioma",
  "precio",
  "cantidad",
  "descripcion",
  "fotos",
  "publicado",
] as const;
export type CampoProducto = (typeof CAMPOS_PRODUCTO)[number];

// Lo que se vuelve a mostrar en el formulario (siempre texto).
export type ValoresProducto = Partial<Record<CampoProducto, string>>;

// Lo que se guarda en la tabla (nombres de columna).
export type DatosProducto = {
  slug: string;
  tipo: Tipo;
  nombre: string;
  edicion: string;
  rareza: string | null;
  estado: string;
  idioma: string;
  precio_centavos: number;
  cantidad: number;
  descripcion: string;
  fotos: string[];
  activa: boolean;
};

export const LIMITES_PRODUCTO = {
  nombre: 120,
  edicion: 120,
  rareza: 60,
  slug: 120,
  descripcion: 2000,
  fotos: 8,
  cantidadMax: 100_000,
} as const;

export type ResultadoValidacion =
  | { ok: true; datos: DatosProducto; valores: ValoresProducto }
  | { ok: false; errores: Partial<Record<CampoProducto, string>>; valores: ValoresProducto };

// Quita espacios y caracteres de control; limita el largo leído.
function texto(valor: unknown, max: number): string {
  if (typeof valor !== "string") return "";
  return valor.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max + 1);
}

// "Carta Pokémon Élite #4" -> "carta-pokemon-elite-4"
export function slugDesdeNombre(nombre: string): string {
  return normalizarBusqueda(nombre)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, LIMITES_PRODUCTO.slug)
    .replace(/-+$/g, "");
}

export function validarProducto(entrada: Record<string, unknown>): ResultadoValidacion {
  const errores: Partial<Record<CampoProducto, string>> = {};

  const nombre = texto(entrada.nombre, LIMITES_PRODUCTO.nombre);
  const slugEscrito = texto(entrada.slug, LIMITES_PRODUCTO.slug).toLowerCase();
  const tipoTexto = texto(entrada.tipo, 40);
  const edicion = texto(entrada.edicion, LIMITES_PRODUCTO.edicion);
  const rarezaTexto = texto(entrada.rareza, LIMITES_PRODUCTO.rareza);
  const estadoTexto = texto(entrada.estado, 40);
  const idiomaTexto = texto(entrada.idioma, 40);
  // Comas solo como separador de miles ("1,299.50"); "12,50" es un error
  // (no se adivina si es decimal).
  const precioCrudo = texto(entrada.precio, 20).replace(/[$\s]/g, "");
  const precioTexto = /^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(precioCrudo)
    ? precioCrudo.replace(/,/g, "")
    : precioCrudo;
  const cantidadTexto = texto(entrada.cantidad, 10);
  const descripcion = texto(entrada.descripcion, LIMITES_PRODUCTO.descripcion);
  const fotosTexto = texto(entrada.fotos, 2000);
  const publicado = entrada.publicado === "si" || entrada.publicado === "on";

  const valores: ValoresProducto = {
    nombre,
    slug: slugEscrito,
    tipo: tipoTexto,
    edicion,
    rareza: rarezaTexto,
    estado: estadoTexto,
    idioma: idiomaTexto,
    precio: precioTexto,
    cantidad: cantidadTexto,
    descripcion,
    fotos: fotosTexto,
    publicado: publicado ? "si" : "",
  };

  if (nombre.length < 1) errores.nombre = "Escribe el nombre.";
  else if (nombre.length > LIMITES_PRODUCTO.nombre) errores.nombre = `Máximo ${LIMITES_PRODUCTO.nombre} caracteres.`;

  const slug = slugEscrito || slugDesdeNombre(nombre);
  if (!slugEscrito && nombre && !slug) {
    errores.slug = "No se pudo armar el slug con el nombre; escríbelo (ej. charizard-ex-151).";
  } else if (!slug || !esSlugValido(slug)) {
    errores.slug = "Solo minúsculas, números y guiones (ej. charizard-ex-151).";
  }

  const tipo = TIPOS.find((t) => t.valor === tipoTexto)?.valor;
  if (!tipo) errores.tipo = "Elige el tipo.";

  if (edicion.length < 1) errores.edicion = "Escribe la edición.";
  else if (edicion.length > LIMITES_PRODUCTO.edicion) errores.edicion = `Máximo ${LIMITES_PRODUCTO.edicion} caracteres.`;

  // Coherencia (CHECK productos_tipo_coherente):
  // sellado: estado "Sellado" y sin rareza; carta suelta: estado de
  // conservación y con rareza.
  let estado = estadoTexto;
  let rareza: string | null = rarezaTexto || null;
  if (tipo === "producto_sellado") {
    estado = ESTADO_SELLADO;
    rareza = null;
  } else if (tipo === "carta_suelta") {
    if (!(ESTADOS as readonly string[]).includes(estadoTexto)) errores.estado = "Elige el estado de la carta.";
    if (!rareza) errores.rareza = "Escribe la rareza.";
    else if (rareza.length > LIMITES_PRODUCTO.rareza) errores.rareza = `Máximo ${LIMITES_PRODUCTO.rareza} caracteres.`;
  }

  const idioma = IDIOMAS.find((i) => i === idiomaTexto);
  if (!idioma) errores.idioma = "Elige el idioma.";

  const precioCentavos = pesosACentavos(precioTexto);
  if (precioCentavos === null || precioCentavos <= 0) {
    errores.precio = "Escribe el precio en pesos (ej. 1250 o 1250.50).";
  }

  const cantidad = /^\d{1,6}$/.test(cantidadTexto) ? Number(cantidadTexto) : NaN;
  if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > LIMITES_PRODUCTO.cantidadMax) {
    errores.cantidad = "Escribe cuántas piezas hay (número entero, 0 o más).";
  }

  if (descripcion.length > LIMITES_PRODUCTO.descripcion) {
    errores.descripcion = `Máximo ${LIMITES_PRODUCTO.descripcion} caracteres.`;
  }

  // Una ruta por línea. Por ahora solo fotos locales /productos/...
  const fotos = fotosTexto
    .split(/\r?\n/)
    .map((f) => f.trim())
    .filter(Boolean);
  if (fotos.length > LIMITES_PRODUCTO.fotos) {
    errores.fotos = `Máximo ${LIMITES_PRODUCTO.fotos} fotos.`;
  } else if (fotos.some((f) => !esFotoLocal(f))) {
    errores.fotos = "Cada foto debe ser una ruta como /productos/archivo.jpg (jpg, png, webp o avif).";
  } else if (new Set(fotos).size !== fotos.length) {
    errores.fotos = "Hay fotos repetidas.";
  }

  if (Object.keys(errores).length > 0 || !tipo || !idioma || precioCentavos === null) {
    return { ok: false, errores, valores: { ...valores, slug } };
  }
  return {
    ok: true,
    valores: { ...valores, slug },
    datos: {
      slug,
      tipo,
      nombre,
      edicion,
      rareza,
      estado,
      idioma,
      precio_centavos: precioCentavos,
      cantidad,
      descripcion,
      fotos,
      activa: publicado,
    },
  };
}
