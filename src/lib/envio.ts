import "server-only";

// Envío: tarifa fija y, si la tienda lo configura, envío GRATIS a partir de
// un subtotal.
// - La tarifa se define aquí (ENVIO_FIJO_CENTAVOS) y el servidor se la pasa a
//   crear_pedido.
// - El monto de envío gratis NO está aquí: su ÚNICA fuente es la base
//   (public.ajustes_tienda.envio_gratis_desde_centavos, migración 0014).
//   crear_pedido lo lee y decide con el subtotal REAL; el carrito y el
//   checkout lo leen con envio_gratis_desde_centavos() (envio-gratis.ts) y
//   usan calcularEnvio() de abajo, que aplica la misma regla.
// Solo se usa en el servidor: el navegador recibe el costo ya calculado.

// $150.00 MXN por pedido.
export const ENVIO_FIJO_CENTAVOS = 15000; // TARIFA PROVISIONAL, CONFIRMAR CON JAVI

// Tarifa normal que el servidor manda a crear_pedido (la base decide si al
// final es gratis).
export function costoEnvioCentavos(hayProductos: boolean): number {
  return hayProductos ? ENVIO_FIJO_CENTAVOS : 0;
}

export type CalculoEnvio = {
  envioCentavos: number;
  /** true solo si hay productos y el subtotal alcanzó el monto de envío gratis. */
  gratis: boolean;
  /** Cuánto falta para el envío gratis (null si no hay envío gratis o ya se alcanzó). */
  faltanCentavos: number | null;
};

// MISMA regla que crear_pedido (0014): gratis si hay monto y
// subtotal >= monto; si no, la tarifa. Carrito vacío: 0, sin "gratis".
export function calcularEnvio(subtotalCentavos: number, hayProductos: boolean, gratisDesdeCentavos: number | null): CalculoEnvio {
  if (!hayProductos) return { envioCentavos: 0, gratis: false, faltanCentavos: null };
  if (gratisDesdeCentavos !== null && subtotalCentavos >= gratisDesdeCentavos) {
    return { envioCentavos: 0, gratis: true, faltanCentavos: null };
  }
  return {
    envioCentavos: ENVIO_FIJO_CENTAVOS,
    gratis: false,
    faltanCentavos: gratisDesdeCentavos === null ? null : gratisDesdeCentavos - subtotalCentavos,
  };
}
