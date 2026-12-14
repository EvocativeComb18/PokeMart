import Link from "next/link";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import {
  FILTROS_PEDIDOS,
  LIMITE_PEDIDOS_ADMIN,
  listarPedidosAdmin,
  type PedidoLista,
} from "@/lib/admin/pedidos";
import { ETIQUETA_ESTADO, fecha } from "@/lib/admin/textos-pedido";
import { formatoMXN } from "@/lib/dinero";

// Lista de pedidos: SIN datos personales (los ve solo el detalle).
export default async function PedidosAdminPage({ searchParams }: PageProps<"/admin/pedidos">) {
  const admin = await requireAdmin();
  const p = await searchParams;
  const filtro = FILTROS_PEDIDOS.find((f) => f.valor === p.estado)?.valor ?? "por_enviar";

  let pedidos: PedidoLista[] | null = null;
  try {
    pedidos = await listarPedidosAdmin(filtro);
  } catch {
    pedidos = null;
  }

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <h1 className="mt-8 text-[32px] font-bold tracking-[-0.03em]">Pedidos</h1>
      <nav aria-label="Filtrar pedidos" className="mt-6 flex flex-wrap gap-4 text-[15px]">
        {FILTROS_PEDIDOS.map((f) => (
          <Link
            key={f.valor}
            href={`/admin/pedidos?estado=${f.valor}`}
            aria-current={f.valor === filtro ? "page" : undefined}
            className={f.valor === filtro ? "font-semibold text-text" : "text-accent hover:underline"}
          >
            {f.etiqueta}
          </Link>
        ))}
      </nav>
      {pedidos === null ? (
        <p role="alert" className="mt-6 text-muted">No pudimos leer los pedidos. Recarga la página.</p>
      ) : pedidos.length === 0 ? (
        <p className="mt-6 text-muted">No hay pedidos aquí.</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[15px]">
            <thead className="text-muted">
              <tr>
                <th className="py-2 font-normal">Pedido</th>
                <th className="py-2 font-normal">Creado</th>
                <th className="py-2 font-normal">Estado</th>
                <th className="py-2 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody>
              {pedidos.map((pedido) => (
                <tr key={pedido.id} className="border-t border-line">
                  <td className="py-3">
                    <Link href={`/admin/pedidos/${pedido.id}`} className="text-accent hover:underline">
                      #{pedido.numero}
                    </Link>
                  </td>
                  <td className="py-3">{fecha(pedido.creado_en)}</td>
                  <td className="py-3">
                    {ETIQUETA_ESTADO[pedido.estado] ?? pedido.estado}
                    {pedido.requiere_revision && (
                      <span className="ml-2 rounded-full bg-[#ffd60a]/15 px-2 py-0.5 text-[13px] text-[#ffd60a]">En revisión</span>
                    )}
                  </td>
                  <td className="py-3 text-right tabular-nums">{formatoMXN(pedido.total_centavos)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pedidos.length >= LIMITE_PEDIDOS_ADMIN && (
            <p className="mt-3 text-[13px] text-muted">Se muestran los {LIMITE_PEDIDOS_ADMIN} más recientes.</p>
          )}
        </div>
      )}
    </main>
  );
}
