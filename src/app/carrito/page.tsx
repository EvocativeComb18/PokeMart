import type { Metadata } from "next";
import { Suspense } from "react";
import { AvisoPedidoPendiente } from "@/components/checkout/aviso-pedido-pendiente";
import { VistaCarrito } from "@/components/carrito/vista-carrito";
import { CONTENEDOR } from "@/components/contenedor";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Tu carrito"),
  // El carrito es personal: no debe aparecer en buscadores.
  robots: { index: false, follow: true },
};

// El contenido depende del navegador (localStorage), así que lo arma
// VistaCarrito en el cliente, pidiendo los precios al servidor.
export default function CarritoPage() {
  return (
    <div className={`pt-8 pb-20 ${CONTENEDOR}`}>
      <h1 className="text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
        Tu carrito
      </h1>
      {/* Aviso de pedido sin pagar (cookie de este navegador), armado en el servidor. */}
      <Suspense fallback={null}>
        <AvisoPedidoPendiente />
      </Suspense>
      <VistaCarrito />
    </div>
  );
}
