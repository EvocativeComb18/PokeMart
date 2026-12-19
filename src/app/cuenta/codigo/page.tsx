import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { tituloPagina } from "@/config/marca";
import { requireSesionCuenta } from "@/lib/auth";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { FormCodigo } from "./form-codigo";

export const metadata: Metadata = {
  title: tituloPagina("Verificación en dos pasos"),
  robots: { index: false, follow: false },
};

export default function PaginaCodigo({ searchParams }: PageProps<"/cuenta/codigo">) {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 pt-24">
      <h1 className="text-[32px] font-bold tracking-[-0.03em]">Código de verificación</h1>
      <Suspense fallback={<p className="mt-2 text-muted">Cargando…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/cuenta/codigo">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeRedirectPath(typeof sp.next === "string" ? sp.next : undefined);
  const cuenta = await requireSesionCuenta(`/cuenta/codigo?next=${encodeURIComponent(next)}`);
  if (cuenta.nivelActual === "aal2") redirect(next);
  // Sin dispositivo registrado no hay código que pedir.
  if (cuenta.dispositivos.length === 0) redirect("/cuenta/seguridad");

  return (
    <>
      <p className="mt-2 mb-8 text-muted">
        Abre tu app de autenticación (Google Authenticator, 1Password u otra) y escribe el código de 6 dígitos de la tienda.
      </p>
      <FormCodigo next={next} />
    </>
  );
}
