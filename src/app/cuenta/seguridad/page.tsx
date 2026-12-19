import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { tituloPagina } from "@/config/marca";
import { requireSesionCuenta } from "@/lib/auth";
import { MAX_DISPOSITIVOS } from "@/lib/admin/mfa";
import { logout } from "@/app/login/actions";
import { RegistroDispositivo } from "./registro-dispositivo";

export const metadata: Metadata = {
  title: tituloPagina("Seguridad"),
  robots: { index: false, follow: false },
};

export default function PaginaSeguridad({ searchParams }: PageProps<"/cuenta/seguridad">) {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-5 pt-24 pb-16">
      <h1 className="text-[32px] font-bold tracking-[-0.03em]">Verificación en dos pasos</h1>
      <Suspense fallback={<p className="mt-2 text-muted">Cargando…</p>}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const fecha = new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" });

async function Contenido({ searchParams }: { searchParams: PageProps<"/cuenta/seguridad">["searchParams"] }) {
  const sp = await searchParams;
  const cuenta = await requireSesionCuenta("/cuenta/seguridad");
  const cantidad = cuenta.dispositivos.length;
  // Con un dispositivo ya registrado, primero el código (para ver o agregar).
  if (cantidad > 0 && cuenta.nivelActual !== "aal2") redirect("/cuenta/codigo?next=/cuenta/seguridad");
  const listo = sp.listo === "1" && cantidad > 0;

  return (
    <div className="mt-2 grid gap-8">
      <p className="text-muted">
        Para entrar al panel se pide tu contraseña y, después, un código de 6 dígitos que genera una app en tu teléfono
        (Google Authenticator, 1Password u otra). Así, aunque alguien sepa tu contraseña, no puede entrar sin tu teléfono.
      </p>

      {listo && (
        <p role="status" className="rounded-xl border border-line bg-surface p-4">
          Listo: tu dispositivo quedó registrado. Desde ahora, cada vez que inicies sesión te pediremos el código.
        </p>
      )}

      {cantidad === 0 && cuenta.exigido && (
        <p role="alert" className="rounded-xl border border-line bg-surface p-4">
          Para entrar al panel primero registra tu teléfono.
        </p>
      )}

      <section aria-labelledby="dispositivos" className="grid gap-3">
        <h2 id="dispositivos" className="text-[19px] font-semibold">
          Dispositivos registrados ({cantidad} de {MAX_DISPOSITIVOS})
        </h2>
        {cantidad === 0 ? (
          <p className="text-muted">Todavía no hay ninguno.</p>
        ) : (
          <ul className="grid gap-2">
            {cuenta.dispositivos.map((d) => (
              <li key={d.creado + d.nombre} className="rounded-xl border border-line bg-surface px-4 py-3">
                <span className="block">{d.nombre}</span>
                <span className="text-[13px] text-muted">Registrado el {fecha.format(new Date(d.creado))}</span>
              </li>
            ))}
          </ul>
        )}
        {cantidad === 1 && (
          <p className="text-[13px] text-muted">
            Recomendado: registra un segundo dispositivo de respaldo (otro teléfono o un gestor de contraseñas) por si pierdes el primero.
          </p>
        )}
      </section>

      {cantidad < MAX_DISPOSITIVOS && <RegistroDispositivo primero={cantidad === 0} />}

      <p className="text-[13px] text-muted">
        ¿Perdiste un dispositivo? Quien administra Supabase lo quita en Authentication → Users (tu usuario → factores) y tú registras uno nuevo aquí.
      </p>

      <div className="flex flex-wrap items-center gap-5">
        {(cantidad > 0 || !cuenta.exigido) && (
          <Link href="/admin" className="inline-flex min-h-11 items-center text-accent hover:underline">Ir al panel</Link>
        )}
        <form action={logout}>
          <button type="submit" className="min-h-11 text-[15px] text-accent hover:underline">Cerrar sesión</button>
        </form>
      </div>
    </div>
  );
}
