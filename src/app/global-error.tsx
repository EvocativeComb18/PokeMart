"use client";

// Último recurso: falla el layout principal. Sin detalles técnicos.
import "./globals.css";

export default function ErrorGlobal({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es-MX">
      <body className="flex min-h-full flex-col items-center px-5 pt-24 text-center font-sans">
        <h1 className="text-[32px] font-bold">Algo salió mal.</h1>
        <p className="mt-3 text-[17px] text-muted">Intenta de nuevo en un momento.</p>
        <button
          type="button"
          onClick={() => reset()}
          className="mt-7 rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white"
        >
          Intentar de nuevo
        </button>
      </body>
    </html>
  );
}
