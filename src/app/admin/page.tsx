import Link from "next/link";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { contadoresAdmin } from "@/lib/admin/pedidos";

export default async function AdminPage() {
  const admin = await requireAdmin();
  // admin_contadores (0008): revisa is_admin() por dentro.
  const c = await contadoresAdmin();

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <h1 className="mt-8 text-[32px] font-bold tracking-[-0.03em]">Panel</h1>
      {!c && <p role="alert" className="mt-4 text-muted">No pudimos leer los contadores.</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Tarjeta href="/admin/pedidos?estado=por_enviar" titulo="Por enviar" valor={c?.por_enviar} />
        <Tarjeta href="/admin/pedidos?estado=en_revision" titulo="En revisión" valor={c?.en_revision} destacar />
        <Tarjeta href="/admin/pedidos?estado=pendientes" titulo="Sin pagar" valor={c?.pendientes_pago} />
        <Tarjeta href="/admin/pedidos?estado=enviados" titulo="Enviados" valor={c?.enviados} />
        <Tarjeta href="/admin/productos?estado=publicado" titulo="Productos publicados" valor={c?.productos_publicados} />
        <Tarjeta href="/admin/productos?estado=borrador" titulo="Borradores" valor={c?.productos_borrador} />
      </div>
    </main>
  );
}

function Tarjeta({ href, titulo, valor, destacar }: { href: string; titulo: string; valor?: number; destacar?: boolean }) {
  return (
    <Link href={href} className="rounded-[22px] bg-surface p-6 hover:bg-surface-2">
      <p className="text-[15px] text-muted">{titulo}</p>
      <p className={`mt-1 text-[32px] font-semibold tabular-nums ${destacar && valor ? "text-[#ffd60a]" : ""}`}>
        {valor ?? "—"}
      </p>
    </Link>
  );
}
