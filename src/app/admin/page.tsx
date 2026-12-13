import Link from "next/link";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { contarProductosAdmin } from "@/lib/admin/productos";

export default async function AdminPage() {
  const admin = await requireAdmin();
  let conteo: { borradores: number; publicados: number } | null = null;
  try {
    conteo = await contarProductosAdmin();
  } catch {
    conteo = null;
  }

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <h1 className="mt-8 text-[32px] font-bold tracking-[-0.03em]">Panel</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link href="/admin/productos" className="rounded-[22px] bg-surface p-6 hover:bg-surface-2">
          <p className="text-[21px] font-semibold">Productos</p>
          <p className="mt-1 text-[15px] text-muted">
            {conteo
              ? `${conteo.publicados} publicados · ${conteo.borradores} borradores`
              : "No pudimos contar los productos."}
          </p>
        </Link>
        <div className="rounded-[22px] bg-surface p-6 opacity-60">
          <p className="text-[21px] font-semibold">Pedidos</p>
          <p className="mt-1 text-[15px] text-muted">Próximamente (etapa B).</p>
        </div>
      </div>
    </main>
  );
}
