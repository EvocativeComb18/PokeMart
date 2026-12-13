import type { Metadata } from "next";
import { Suspense } from "react";
import { AvisoPedidoPendiente } from "@/components/checkout/aviso-pedido-pendiente";
import Link from "next/link";
import { FormularioCheckout } from "@/components/checkout/formulario-checkout";
import { CONTENEDOR } from "@/components/contenedor";

export const metadata: Metadata = {
  title: "Pagar | PokeMart",
  robots: { index: false, follow: false },
};

// El carrito vive en el navegador, así que el formulario se arma en el
// cliente. Todo lo importante (precios, stock, pedido) lo decide el servidor.
export default function CheckoutPage() {
  return (
    <div className={`pt-8 pb-20 ${CONTENEDOR}`}>
      <Link href="/carrito" className="text-[15px] text-accent hover:underline">
        ← Carrito
      </Link>
      <h1 className="mt-4 text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
        Datos de envío
      </h1>
      {/* Aviso de pedido sin pagar (cookie de este navegador), armado en el servidor. */}
      <Suspense fallback={null}>
        <AvisoPedidoPendiente />
      </Suspense>
      <FormularioCheckout />
    </div>
  );
}
