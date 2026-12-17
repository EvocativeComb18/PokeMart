import "server-only";

// Cookie del pedido pendiente (nombre en nombre-cookie.ts): recuerda en ESTE navegador el último pedido que
// se mandó a pagar, para el aviso "Tienes un pedido sin pagar" en /carrito y
// /checkout y para cancelar.
//
// - Solo lleva el uuid del pedido (imposible de adivinar). Nada personal.
// - httpOnly: el JavaScript de la página no la puede leer.
// - sameSite=lax: no viaja en peticiones POST de otros sitios.
// - secure en producción (solo https).
// - Dura 1 hora; el pedido vence antes.

import { cookies } from "next/headers";
import { esUuid } from "@/lib/carrito/reglas";
import { COOKIE_PEDIDO, COOKIE_PEDIDO_ANTERIOR } from "./nombre-cookie";

export { COOKIE_PEDIDO };
const DURACION_S = 60 * 60;

export async function guardarCookiePedido(pedidoId: string): Promise<void> {
  const almacen = await cookies();
  if (almacen.has(COOKIE_PEDIDO_ANTERIOR)) almacen.delete(COOKIE_PEDIDO_ANTERIOR);
  almacen.set(COOKIE_PEDIDO, pedidoId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: DURACION_S,
    path: "/",
  });
}

// uuid en minúsculas, o null si no hay cookie o no es un uuid.
export async function leerCookiePedido(): Promise<string | null> {
  const almacen = await cookies();
  // La anterior solo si no hay nueva (pedidos hechos antes del cambio de nombre).
  const valor = (almacen.get(COOKIE_PEDIDO) ?? almacen.get(COOKIE_PEDIDO_ANTERIOR))?.value?.toLowerCase();
  return valor && esUuid(valor) ? valor : null;
}

export async function borrarCookiePedido(): Promise<void> {
  const almacen = await cookies();
  almacen.delete(COOKIE_PEDIDO);
  if (almacen.has(COOKIE_PEDIDO_ANTERIOR)) almacen.delete(COOKIE_PEDIDO_ANTERIOR);
}
