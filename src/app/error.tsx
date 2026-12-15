"use client";

// Error inesperado en una página. NUNCA se muestran detalles técnicos (el
// mensaje del error podría traer datos); solo un texto fijo y un botón para
// reintentar. El servidor ya registró el código del error.
import Link from "next/link";

export default function ErrorDePagina({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto w-full max-w-[640px] flex-1 px-5 pt-24 pb-20 text-center">
      <h1 className="text-[clamp(28px,4vw,40px)] font-bold tracking-[-0.03em]">Algo salió mal.</h1>
      <p className="mt-3 text-[17px] text-muted">
        No pudimos cargar esta página. Intenta de nuevo en un momento. Si estabas pagando, no
        vuelvas a pagar: revisa primero el estado de tu pedido.
      </p>
      <div className="mt-7 flex justify-center gap-3">
        <button
          type="button"
          onClick={() => reset()}
          className="rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press"
        >
          Intentar de nuevo
        </button>
        <Link href="/" className="rounded-full bg-white/10 px-6 py-3 text-[17px] font-medium text-white hover:bg-white/15">
          Inicio
        </Link>
      </div>
    </main>
  );
}
