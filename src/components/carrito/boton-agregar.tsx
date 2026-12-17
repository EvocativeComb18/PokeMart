"use client";

import Link from "next/link";
import { useState } from "react";
import { agregar, useCarrito } from "@/lib/carrito/almacen";
import { MAX_CANTIDAD_POR_PRODUCTO } from "@/lib/carrito/reglas";

// Botón "Agregar al carrito" del detalle de producto.
// `stock` viene del servidor al mostrar la página y es solo informativo:
// el carrito lo vuelve a revisar con el servidor, y la verificación real
// (atómica) será al crear el pedido.
export function BotonAgregar({ id, stock }: { id: string; stock: number }) {
  const carrito = useCarrito();
  const [agregado, setAgregado] = useState(false);

  const enCarrito = carrito.find((l) => l.id === id)?.cantidad ?? 0;
  const limite = Math.min(stock, MAX_CANTIDAD_POR_PRODUCTO);
  const agotado = stock <= 0;
  const alLimite = !agotado && enCarrito >= limite;

  let texto = "Agregar al carrito";
  if (agotado) texto = "Agotado";
  else if (alLimite) texto = "Ya tienes el máximo";

  return (
    <div className="mt-6">
      <button
        type="button"
        disabled={agotado || alLimite}
        onClick={() => {
          agregar(id, stock);
          setAgregado(true);
        }}
        className="w-full rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white motion-safe:transition-colors hover:bg-accent-press disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-muted sm:w-auto"
      >
        {texto}
      </button>

      {/* aria-live: los lectores de pantalla anuncian el cambio. */}
      <p aria-live="polite" className="mt-3 min-h-[1.5em] text-[15px] text-muted">
        {agregado && enCarrito > 0 ? (
          <>
            Tienes {enCarrito} en tu carrito ·{" "}
            <Link href="/carrito" className="inline-flex min-h-11 items-center text-accent hover:underline">
              Ver carrito
            </Link>
          </>
        ) : alLimite ? (
          <>
            {limite < MAX_CANTIDAD_POR_PRODUCTO
              ? `Ya tienes en tu carrito todas las piezas disponibles (${limite}).`
              : `El máximo por compra es ${MAX_CANTIDAD_POR_PRODUCTO} piezas.`}{" "}
            <Link href="/carrito" className="inline-flex min-h-11 items-center text-accent hover:underline">
              Ver carrito
            </Link>
          </>
        ) : null}
      </p>
    </div>
  );
}
