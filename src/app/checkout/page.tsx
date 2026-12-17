import type { Metadata } from "next";
import { Suspense } from "react";
import { AvisoPedidoPendiente } from "@/components/checkout/aviso-pedido-pendiente";
import Link from "next/link";
import { FormularioCheckout } from "@/components/checkout/formulario-checkout";
import { CONTENEDOR } from "@/components/contenedor";
import { correoConfigurado } from "@/lib/correo/resend";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Pagar"),
  robots: { index: false, follow: false },
};

// El carrito vive en el navegador, así que el formulario se arma en el
// cliente. Todo lo importante (precios, stock, pedido) lo decide el servidor.
export default function CheckoutPage({ searchParams }: PageProps<"/checkout">) {
  return (
    <div className={`pt-8 pb-20 ${CONTENEDOR}`}>
      <Link href="/carrito" className="text-[15px] text-accent hover:underline">
        ← Carrito
      </Link>
      <h1 className="mt-4 text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
        Datos de envío
      </h1>
      <Suspense fallback={null}>
        <AvisoReintento searchParams={searchParams} />
      </Suspense>
      {/* Aviso de pedido sin pagar (cookie de este navegador), armado en el servidor. */}
      <Suspense fallback={null}>
        <AvisoPedidoPendiente />
      </Suspense>
      <FormularioCheckout conCorreo={correoConfigurado()} />
    </div>
  );
}

// Después de "Cancelar y volver a intentar": texto FIJO (nunca el de la URL).
async function AvisoReintento({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { aviso } = await searchParams;
  if (aviso !== "reintentar") return null;
  return (
    <p role="status" className="mt-6 rounded-[18px] bg-[#30d158]/10 p-4 text-[15px]">
      Cancelamos tu pedido anterior y liberamos sus piezas. Tu carrito sigue igual: revisa tus
      datos y vuelve a pagar.
    </p>
  );
}
