// Reglas del carrito que comparten el navegador y el servidor.
// El navegador las usa solo para mostrar botones; el servidor las vuelve a
// aplicar siempre, porque no confía en lo que le manda el navegador.

// Una línea del carrito: SOLO el id del producto y la cantidad. Nunca precios.
export type LineaCarrito = { id: string; cantidad: number };

// Máximo de piezas de un mismo producto por compra.
export const MAX_CANTIDAD_POR_PRODUCTO = 10; // LÍMITE PROVISIONAL, CONFIRMAR CON JAVI

// Máximo de productos distintos en un carrito.
export const MAX_LINEAS = 30;

// Cualquier uuid en forma 8-4-4-4-12 en hexadecimal (no exige versión 4).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function esUuid(valor: unknown): valor is string {
  return typeof valor === "string" && UUID.test(valor);
}
