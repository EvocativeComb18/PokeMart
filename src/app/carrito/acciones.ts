"use server";

// Server Action: la puerta por la que el navegador pide la cotización.
//
// ⚠️ Cualquiera puede llamarla con un POST armado a mano, sin pasar por la
// página. Por eso:
// - Recibe `unknown` y cotizar() valida todo a mano.
// - No necesita sesión: solo lee productos activos, igual que el catálogo.
// - Ante cualquier error inesperado responde un mensaje genérico, sin detalles.
// - Pendiente antes de lanzar: límite de peticiones (ver CLAUDE.md).

import { cotizar, type Cotizacion } from "@/lib/carrito/cotizar";
import { registrarError } from "@/lib/registro";

export async function cotizarCarrito(entrada: unknown): Promise<Cotizacion> {
  try {
    return await cotizar(entrada);
  } catch (error) {
    registrarError("carrito/acciones", error);
    return {
      ok: false,
      error: "No pudimos actualizar tu carrito. Intenta de nuevo en un momento.",
    };
  }
}
