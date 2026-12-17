// Nombre de la cookie del pedido pendiente (ver cookie.ts). Archivo aparte,
// sin "server-only", para que el Aviso de privacidad muestre el nombre real.
//
// NEUTRAL a propósito (sin el nombre de la tienda): si la tienda cambia de
// nombre (src/config/marca.ts), los pedidos pendientes no se pierden.
export const COOKIE_PEDIDO = "pedido_pendiente";

// Nombre anterior (cuando llevaba el nombre de la tienda). Se sigue leyendo
// mientras pueda existir (dura 1 hora) y se borra al guardar la nueva.
export const COOKIE_PEDIDO_ANTERIOR = "pokemart_pedido";
