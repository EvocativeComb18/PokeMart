import Link from "next/link";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { LIMITE_LISTA_ADMIN, listarProductosAdmin, type ProductoAdmin } from "@/lib/admin/productos";
import {
  enlaceListaAdmin,
  FILTROS_ADMIN,
  leerFiltrosAdmin,
  MAX_BUSQUEDA_ADMIN,
  POCAS_PIEZAS,
} from "@/lib/admin/lista-productos";
import { formatoMXN } from "@/lib/dinero";

// Mensajes fijos: el texto de la URL nunca se muestra tal cual.
const AVISOS: Record<string, string> = {
  creado: "Producto creado.",
  guardado: "Cambios guardados.",
};

export default async function ProductosAdminPage({ searchParams }: PageProps<"/admin/productos">) {
  const admin = await requireAdmin();
  const p = await searchParams;
  // Búsqueda (?q=) y filtro (?estado=) validados en el servidor.
  const filtros = leerFiltrosAdmin(p);
  const aviso = typeof p.aviso === "string" && Object.hasOwn(AVISOS, p.aviso) ? AVISOS[p.aviso] : undefined;

  let productos: ProductoAdmin[] | null = null;
  try {
    productos = await listarProductosAdmin(filtros);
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
      {/* GET normal: la búsqueda queda en la URL (?q=) y funciona sin JavaScript. */}
      <form role="search" action="/admin/productos" className="mt-6 flex max-w-[560px] flex-wrap gap-3">
        {filtros.estado !== "todos" && <input type="hidden" name="estado" value={filtros.estado} />}
        <label htmlFor="q" className="sr-only">
          Buscar por nombre
        </label>
        <input
          id="q"
          name="q"
          type="search"
          maxLength={MAX_BUSQUEDA_ADMIN}
          defaultValue={filtros.busqueda ?? ""}
          placeholder="Buscar por nombre (sin acentos también)"
          className="min-w-0 flex-1 rounded-[12px] border border-line bg-surface-2 px-4 py-2.5 text-[16px] text-text placeholder:text-muted"
        />
        <button type="submit" className="min-h-11 rounded-full bg-white/10 px-5 text-[15px] font-medium hover:bg-white/15">
          Buscar
        </button>
        {filtros.busqueda && (
          <Link href={enlaceListaAdmin({ estado: filtros.estado })} className="inline-flex min-h-11 items-center text-[15px] text-accent hover:underline">
            Quitar búsqueda
          </Link>
        )}
      </form>
      <nav aria-label="Filtrar por estado" className="mt-3 flex flex-wrap gap-x-4 text-[15px]">
        {FILTROS_ADMIN.map((f) => (
          <Link
            key={f.valor}
            href={enlaceListaAdmin({ estado: f.valor, busqueda: filtros.busqueda })}
            aria-current={f.valor === filtros.estado ? "page" : undefined}
            className={`inline-flex min-h-11 items-center ${f.valor === filtros.estado ? "font-semibold text-text" : "text-accent hover:underline"}`}
          >
            {f.etiqueta}
            {f.valor === "pocas" && <span className="ml-1 text-muted">({POCAS_PIEZAS} o menos)</span>}
          </Link>
        ))}
      </nav>

      {productos === null ? (
        <p role="alert" className="mt-6 text-muted">No pudimos leer los productos. Recarga la página.</p>
      ) : productos.length === 0 ? (
        <p className="mt-6 text-muted">
          {filtros.busqueda || filtros.estado !== "todos" ? "Ningún producto coincide." : "No hay productos aquí todavía."}
        </p>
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
                  <td className={`py-3 text-right tabular-nums ${producto.cantidad <= POCAS_PIEZAS ? "text-[#ffd60a]" : ""}`}>
                    {producto.cantidad}
                  </td>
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
