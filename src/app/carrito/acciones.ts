"use server";

// Server Action: la puerta por la que el navegador pide la cotización.
//
// ⚠️ Cualquiera puede llamarla con un POST armado a mano, sin pasar por la
// página. Por eso:
// - Recibe `unknown` y cotizar() valida todo a mano.
// - No necesita sesión: solo lee productos activos, igual que el catálogo.
// - Ante cualquier error inesperado responde un mensaje genérico, sin detalles.
// - Límite por IP (src/lib/limite-ip.ts, cubeta cotizar).

import { cotizar, type Cotizacion } from "@/lib/carrito/cotizar";
import { limitar, mensajeLimite } from "@/lib/limite-ip";
import { registrarError } from "@/lib/registro";

export async function cotizarCarrito(entrada: unknown): Promise<Cotizacion> {
  // Límite por IP (cubeta cotizar).
  const limite = await limitar("cotizar");
  if (!limite.permitido) return { ok: false, error: mensajeLimite(limite) };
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
