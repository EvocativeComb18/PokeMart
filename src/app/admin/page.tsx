import { requireAdmin } from "@/lib/auth";
import { logout } from "@/app/login/actions";

export default async function AdminPage() {
  const admin = await requireAdmin();

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 pt-24">
      <h1 className="text-[32px] font-bold tracking-[-0.03em]">Hola, admin</h1>
      <p className="mt-2 text-muted">Sesión iniciada como {admin.email}.</p>
      <form action={logout} className="mt-8">
        <button type="submit" className="text-accent hover:underline">
          Cerrar sesión
        </button>
      </form>
    </main>
  );
}
