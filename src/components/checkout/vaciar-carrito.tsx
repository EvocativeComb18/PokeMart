"use client";

import { useEffect } from "react";
import { reemplazar } from "@/lib/carrito/almacen";

// Vacía el carrito del navegador. Solo se muestra cuando el SERVIDOR ya
// confirmó que el pedido está pagado.
export function VaciarCarrito() {
  useEffect(() => {
    reemplazar([]);
  }, []);
  return null;
}
