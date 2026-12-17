import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Iniciar sesión"),
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-sm flex-1 px-5 pt-24">
      <h1 className="text-[32px] font-bold tracking-[-0.03em]">Iniciar sesión</h1>
      <p className="mt-2 mb-8 text-muted">Acceso para administración de la tienda.</p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
