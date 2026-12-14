import Link from "next/link";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import {
  LIMITE_LISTA_ADMIN,
  listarProductosAdmin,
  type FiltroPublicacion,
  type ProductoAdmin,
} from "@/lib/admin/productos";
import { formatoMXN } from "@/lib/dinero";

// Mensajes fijos: el texto de la URL nunca se muestra tal cual.
const AVISOS: Record<string, string> = {
  creado: "Producto creado.",
  guardado: "Cambios guardados.",
};
const FILTROS: { valor: FiltroPublicacion; etiqueta: string }[] = [
  { valor: "todos", etiqueta: "Todos" },
  { valor: "borrador", etiqueta: "Borradores" },
  { valor: "publicado", etiqueta: "Publicados" },
];

export default async function ProductosAdminPage({ searchParams }: PageProps<"/admin/productos">) {
  const admin = await requireAdmin();
  const p = await searchParams;
  const filtro = FILTROS.find((f) => f.valor === p.estado)?.valor ?? "todos";
  const aviso = typeof p.aviso === "string" && Object.hasOwn(AVISOS, p.aviso) ? AVISOS[p.aviso] : undefined;

  let productos: ProductoAdmin[] | null = null;
  try {
    productos = await listarProductosAdmin(filtro);
  } catch {
    productos = null;
  }

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-bold tracking-[-0.03em]">Productos</h1>
        <Link href="/admin/productos/nuevo" className="rounded-full bg-accent px-5 py-2.5 text-[15px] font-medium text-white hover:bg-accent-press">
          Nuevo producto
        </Link>
      </div>
      {aviso && (
        <p role="status" className="mt-4 rounded-[18px] bg-[#30d158]/10 p-4 text-[15px]">
          {aviso}
        </p>
      )}
      <nav aria-label="Filtrar por estado" className="mt-6 flex gap-4 text-[15px]">
        {FILTROS.map((f) => (
          <Link
            key={f.valor}
            href={f.valor === "todos" ? "/admin/productos" : `/admin/productos?estado=${f.valor}`}
            aria-current={f.valor === filtro ? "page" : undefined}
            className={f.valor === filtro ? "font-semibold text-text" : "text-accent hover:underline"}
          >
            {f.etiqueta}
          </Link>
        ))}
      </nav>

      {productos === null ? (
        <p role="alert" className="mt-6 text-muted">No pudimos leer los productos. Recarga la página.</p>
      ) : productos.length === 0 ? (
        <p className="mt-6 text-muted">No hay productos aquí todavía.</p>
      ) : (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-muted">
              <tr>
                <th className="py-2 font-normal">Nombre</th>
                <th className="py-2 font-normal">Tipo</th>
                <th className="py-2 text-right font-normal">Precio</th>
                <th className="py-2 text-right font-normal">Piezas</th>
                <th className="py-2 font-normal">Estado</th>
              </tr>
            </thead>
            <tbody>
              {productos.map((producto) => (
                <tr key={producto.id} className="border-t border-line">
                  <td className="py-3">
                    <Link href={`/admin/productos/${producto.id}`} className="text-accent hover:underline">
                      {producto.nombre}
                    </Link>
                    <span className="block text-[13px] text-muted">{producto.slug}</span>
                  </td>
                  <td className="py-3">{producto.tipo === "carta_suelta" ? "Carta suelta" : "Sellado"}</td>
                  <td className="py-3 text-right tabular-nums">{formatoMXN(producto.precio_centavos)}</td>
                  <td className="py-3 text-right tabular-nums">{producto.cantidad}</td>
                  <td className="py-3">
                    <span className={`rounded-full px-2.5 py-1 text-[13px] ${producto.activa ? "bg-[#30d158]/15 text-[#30d158]" : "bg-white/10 text-muted"}`}>
                      {producto.activa ? "Publicado" : "Borrador"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {productos.length >= LIMITE_LISTA_ADMIN && (
            <p className="mt-3 text-[13px] text-muted">Se muestran los {LIMITE_LISTA_ADMIN} más recientes.</p>
          )}
        </div>
      )}
    </main>
  );
}
