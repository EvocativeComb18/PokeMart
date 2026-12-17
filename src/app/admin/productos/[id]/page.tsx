import Link from "next/link";
import { notFound } from "next/navigation";
import { BotonDuplicar } from "@/components/admin/boton-duplicar";
import { FormularioProducto } from "@/components/admin/formulario-producto";
import { GestorFotos } from "@/components/admin/gestor-fotos";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";
import { esUuid } from "@/lib/carrito/reglas";
import { obtenerProductoAdmin } from "@/lib/admin/productos";
import { LIMITES_PRODUCTO } from "@/lib/admin/validar-producto";
import type { Tipo } from "@/types/producto";

// Mensajes fijos: el texto de la URL nunca se muestra tal cual.
const AVISOS: Record<string, string> = {
  creado: "Producto creado. Ahora puedes subir sus fotos.",
  foto_subida: "Foto subida.",
  foto_quitada: "Foto quitada.",
  duplicado:
    "Copia creada como BORRADOR (sin fotos). Revisa nombre, slug, precio y piezas, sube sus fotos y publícala cuando esté lista.",
};

function centavosAPesos(c: number): string {
  return `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
}

export default async function EditarProductoPage({ params, searchParams }: PageProps<"/admin/productos/[id]">) {
  const admin = await requireAdmin();
  const { id: crudo } = await params;
  const p = await searchParams;
  const aviso = typeof p.aviso === "string" && Object.hasOwn(AVISOS, p.aviso) ? AVISOS[p.aviso] : undefined;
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
      {aviso && (
        <p role="status" className="mt-4 rounded-[18px] bg-[#30d158]/10 p-4 text-[15px]">
          {aviso}
        </p>
      )}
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
          publicado: producto.activa ? "si" : "",
        }}
      />
      <BotonDuplicar id={producto.id} />
      <GestorFotos
        id={producto.id}
        actualizadoEn={producto.updated_at}
        fotos={producto.fotos ?? []}
        nombre={producto.nombre}
        slug={producto.slug}
        tipo={producto.tipo as Tipo}
        maximo={LIMITES_PRODUCTO.fotos}
      />
    </main>
  );
}
