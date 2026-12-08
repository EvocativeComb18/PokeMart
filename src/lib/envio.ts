import "server-only";

// Envío con tarifa fija. Este es el ÚNICO lugar donde se define.
// Solo se usa en el servidor: el navegador recibe el costo ya calculado.

// $150.00 MXN por pedido.
export const ENVIO_FIJO_CENTAVOS = 15000; // TARIFA PROVISIONAL, CONFIRMAR CON JAVI

// Un carrito vacío no paga envío.
export function costoEnvioCentavos(hayProductos: boolean): number {
  return hayProductos ? ENVIO_FIJO_CENTAVOS : 0;
}
