import Link from "next/link";
import { logout } from "@/app/login/actions";

// Menú del panel. Solo se muestra dentro de /admin (después de requireAdmin).
export function MenuAdmin({ email }: { email: string | undefined }) {
  return (
    <nav aria-label="Panel de administración" className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-line pb-4 text-[15px]">
      <Link href="/admin" className="inline-flex min-h-11 items-center font-semibold hover:underline">Panel</Link>
      <Link href="/admin/productos" className="inline-flex min-h-11 items-center text-accent hover:underline">Productos</Link>
      <Link href="/admin/pedidos" className="inline-flex min-h-11 items-center text-accent hover:underline">Pedidos</Link>
      <Link href="/cuenta/seguridad" className="inline-flex min-h-11 items-center text-accent hover:underline">Seguridad</Link>
      <span className="ml-auto min-w-0 truncate text-muted">{email}</span>
      <form action={logout}>
        <button type="submit" className="text-accent hover:underline">Cerrar sesión</button>
      </form>
    </nav>
  );
}
