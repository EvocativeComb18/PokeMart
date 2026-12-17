import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";
import { tituloPagina } from "@/config/marca";

export const metadata: Metadata = {
  title: tituloPagina("Admin"),
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <Suspense fallback={<p className="px-5 pt-24 text-muted">Cargando…</p>}>
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}

// El contenido de /admin solo se muestra si requireAdmin() pasa.
// Ojo: cada página y cada acción de admin también deben llamar requireAdmin(),
// porque Next.js genera layout y página en paralelo.
async function AdminGate({ children }: { children: ReactNode }) {
  await requireAdmin();
  return children;
}
