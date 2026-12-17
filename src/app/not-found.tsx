import type { Metadata } from "next";
import Link from "next/link";
import { CONTENEDOR } from "@/components/contenedor";
import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Página no encontrada"),
  robots: { index: false, follow: true },
};

// 404 de todo el sitio (rutas que no existen).
export default function NoEncontrado() {
  return (
    <>
      <SiteNav />
      <main className={`flex-1 pt-24 pb-20 text-center ${CONTENEDOR}`}>
        <p className="text-[15px] text-muted">Error 404</p>
        <h1 className="mt-2 text-[clamp(28px,4vw,40px)] font-bold tracking-[-0.03em]">
          No encontramos esta página.
        </h1>
        <p className="mt-3 text-[17px] text-muted">Puede que el enlace esté mal escrito o que ya no exista.</p>
        <div className="mt-7 flex justify-center gap-3">
          <Link href="/catalogo" className="rounded-full bg-accent px-6 py-3 text-[17px] font-medium text-white hover:bg-accent-press">
            Ver catálogo
          </Link>
          <Link href="/" className="rounded-full bg-white/10 px-6 py-3 text-[17px] font-medium text-white hover:bg-white/15">
            Inicio
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
