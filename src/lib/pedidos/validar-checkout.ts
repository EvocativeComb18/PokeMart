// Validación a mano (sin librerías) del formulario de checkout.
// Lo que llega del navegador puede traer cualquier cosa: solo se leen los
// campos conocidos y se normalizan. La base de datos vuelve a revisar todo
// con sus CHECK (0003_pedidos.sql).

import type { LineaCarrito } from "@/lib/carrito/reglas";
import { validarCarrito } from "@/lib/carrito/validar";
import { ESTADOS_REPUBLICA, LARGOS } from "./reglas";

export const CAMPOS = [
  "nombre",
  "email",
  "telefono",
  "calle_numero",
  "colonia",
  "codigo_postal",
  "ciudad",
  "estado_republica",
  "referencias",
] as const;
export type Campo = (typeof CAMPOS)[number];

export type DatosContacto = Record<Campo, string>;

export type ResultadoCheckout =
  | { ok: true; contacto: DatosContacto; lineas: LineaCarrito[] }
  | {
      ok: false;
      errores: Partial<Record<Campo | "terminos" | "carrito", string>>;
      // Lo que escribió la persona, ya limpio, para volver a llenar el formulario.
      valores: Partial<DatosContacto>;
    };

// Tope del texto del carrito (ids y cantidades en JSON). Con 30 líneas son
// ~2 KB; algo mucho más grande es manipulación.
const MAX_CARRITO_JSON = 8000;

// Quita caracteres de control, junta espacios repetidos y recorta.
function limpiar(valor: unknown, max: number): string {
  if (typeof valor !== "string") return "";
  return valor
    .slice(0, max * 2)
    .replace(/[\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function validarCheckout(entrada: Record<string, unknown>): ResultadoCheckout {
  const errores: Partial<Record<Campo | "terminos" | "carrito", string>> = {};

  const nombre = limpiar(entrada.nombre, LARGOS.nombre[1]);
  const email = limpiar(entrada.email, LARGOS.email[1]).toLowerCase();
  // Teléfono: se aceptan espacios, guiones y paréntesis; se guardan 10 dígitos.
  // Si viene con +52 o 52 al inicio y sobran dígitos, se quita.
  let telefono = limpiar(entrada.telefono, 30).replace(/[\s()-]/g, "");
  if (/^\+?52\d{10}$/.test(telefono)) telefono = telefono.slice(-10);
  const calle_numero = limpiar(entrada.calle_numero, LARGOS.calle_numero[1]);
  const colonia = limpiar(entrada.colonia, LARGOS.colonia[1]);
  const codigo_postal = limpiar(entrada.codigo_postal, 10).replace(/\s/g, "");
  const ciudad = limpiar(entrada.ciudad, LARGOS.ciudad[1]);
  const estado_republica = limpiar(entrada.estado_republica, 40);
  const referencias = limpiar(entrada.referencias, LARGOS.referencias[1]);

  if (nombre.length < LARGOS.nombre[0]) errores.nombre = "Escribe tu nombre completo.";
  if (!EMAIL.test(email)) errores.email = "Escribe un correo válido.";
  if (!/^\d{10}$/.test(telefono)) errores.telefono = "Escribe un teléfono de 10 dígitos.";
  if (calle_numero.length < LARGOS.calle_numero[0])
    errores.calle_numero = "Escribe la calle y el número.";
  if (colonia.length < LARGOS.colonia[0]) errores.colonia = "Escribe la colonia.";
  if (!/^\d{5}$/.test(codigo_postal)) errores.codigo_postal = "El código postal tiene 5 dígitos.";
  if (ciudad.length < LARGOS.ciudad[0]) errores.ciudad = "Escribe la ciudad o municipio.";
  if (!(ESTADOS_REPUBLICA as readonly string[]).includes(estado_republica))
    errores.estado_republica = "Elige un estado de la lista.";

  // La casilla de términos: un checkbox marcado envía "on".
  if (entrada.acepta_terminos !== "on") {
    errores.terminos = "Para continuar, acepta los Términos y condiciones y el Aviso de privacidad.";
  }

  // Carrito: texto JSON con ids y cantidades, validado igual que en /carrito.
  let lineas: LineaCarrito[] = [];
  const carritoTexto = entrada.carrito;
  if (typeof carritoTexto !== "string" || carritoTexto.length > MAX_CARRITO_JSON) {
    errores.carrito = "No pudimos leer tu carrito. Vuelve a revisarlo.";
  } else {
    let datos: unknown = null;
    try {
      datos = JSON.parse(carritoTexto);
    } catch {
      datos = null;
    }
    const validado = validarCarrito(datos);
    if (!validado || validado.lineas.length === 0) {
      errores.carrito = "Tu carrito está vacío o tiene datos que no reconocimos.";
    } else if (
      validado.descartadas > 0 ||
      validado.idsRecortados.size > 0 ||
      validado.lineasRecortadas
    ) {
      // Algo venía fuera de las reglas: mejor que lo revise antes de pagar.
      errores.carrito = "Tu carrito cambió. Revísalo antes de pagar.";
    } else {
      lineas = validado.lineas;
    }
  }

  const contacto: DatosContacto = {
    nombre,
    email,
    telefono,
    calle_numero,
    colonia,
    codigo_postal,
    ciudad,
    estado_republica,
    referencias,
  };

  if (Object.keys(errores).length > 0) return { ok: false, errores, valores: contacto };
  return { ok: true, contacto, lineas };
}
