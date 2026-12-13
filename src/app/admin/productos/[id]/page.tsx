import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioProducto } from "@/components/admin/formulario-producto";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { esUuid } from "@/lib/carrito/reglas";
import { obtenerProductoAdmin } from "@/lib/admin/productos";

function centavosAPesos(c: number): string {
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
}

export default async function EditarProductoPage({ params }: PageProps<"/admin/productos/[id]">) {
  const admin = await requireAdmin();
  const { id: crudo } = await params;
  const id = crudo.toLowerCase();
  if (!esUuid(id)) notFound();

  const producto = await obtenerProductoAdmin(id);
  if (!producto) notFound();

  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <Link href="/admin/productos" className="mt-8 inline-block text-[15px] text-accent hover:underline">
        ← Productos
      </Link>
      <h1 className="mt-4 text-[32px] font-bold tracking-[-0.03em]">Editar producto</h1>
      <p className="mt-1 text-[15px] text-muted">
        {producto.activa ? "Publicado" : "Borrador"}
        {producto.activa && (
          <>
            {" · "}
            <Link href={`/catalogo/${producto.slug}`} className="text-accent hover:underline">
              Ver en el catálogo
            </Link>
          </>
        )}
      </p>
      <FormularioProducto
        id={producto.id}
        actualizadoEn={producto.updated_at}
        publicadoAntes={producto.activa}
        iniciales={{
          nombre: producto.nombre,
          slug: producto.slug,
          tipo: producto.tipo,
          edicion: producto.edicion,
          rareza: producto.rareza ?? "",
          estado: producto.estado,
          idioma: producto.idioma,
          precio: centavosAPesos(producto.precio_centavos),
          cantidad: String(producto.cantidad),
          descripcion: producto.descripcion,
          fotos: (producto.fotos ?? []).join("\n"),
          publicado: producto.activa ? "si" : "",
        }}
      />
    </main>
  );
}
