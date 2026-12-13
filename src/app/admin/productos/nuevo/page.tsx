import Link from "next/link";
import { FormularioProducto } from "@/components/admin/formulario-producto";
import { MenuAdmin } from "@/components/admin/menu-admin";
import { CONTENEDOR } from "@/components/contenedor";
import { requireAdmin } from "@/lib/auth";

// Los productos nuevos empiezan como Borrador (sin marcar "Publicado").
export default async function NuevoProductoPage() {
  const admin = await requireAdmin();
  return (
    <main className={`pt-10 pb-20 ${CONTENEDOR}`}>
      <MenuAdmin email={admin.email} />
      <Link href="/admin/productos" className="mt-8 inline-block text-[15px] text-accent hover:underline">
        ← Productos
      </Link>
      <h1 className="mt-4 text-[32px] font-bold tracking-[-0.03em]">Nuevo producto</h1>
      <FormularioProducto iniciales={{ tipo: "producto_sellado", cantidad: "0", publicado: "" }} />
    </main>
  );
}
