import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CartaImagen } from "@/components/carta-imagen";
import { Disponibilidad } from "@/components/catalogo/disponibilidad";
import { CONTENEDOR } from "@/components/contenedor";
import { obtenerCartaPorSlug } from "@/lib/catalogo";
import { formatoMXN } from "@/lib/dinero";

export async function generateMetadata({
  params,
}: PageProps<"/catalogo/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const carta = await obtenerCartaPorSlug(slug);
  if (!carta) return { title: "Carta no encontrada | Holo" };
  return {
    title: `${carta.nombre} · ${carta.edicion} | Holo`,
    description: `${carta.nombre} (${carta.edicion}), estado ${carta.estado}, ${carta.idioma}. ${formatoMXN(carta.precioCentavos)} MXN.`,
  };
}

// El slug viene de la URL (dato de la petición): se lee dentro de <Suspense>.
export default function CartaPage({ params }: PageProps<"/catalogo/[slug]">) {
  return (
    <div className={`pt-8 ${CONTENEDOR}`}>
      <Link href="/catalogo" className="text-[15px] text-accent hover:underline">
        ← Catálogo
      </Link>
      <Suspense fallback={<p className="mt-8 text-muted" role="status">Cargando carta…</p>}>
        <Detalle params={params} />
      </Suspense>
    </div>
  );
}

async function Detalle({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const carta = await obtenerCartaPorSlug(slug);
  // No existe o está inactiva (la capa de datos solo devuelve activas).
  if (!carta) notFound();

  const [, ...masFotos] = carta.fotos;

  return (
    <article className="mt-6 grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <CartaImagen
          nombre={carta.nombre}
          slug={carta.slug}
          fotos={carta.fotos}
          prioridad
          className="mx-auto max-w-[420px] shadow-[0_40px_80px_rgba(0,0,0,.7)]"
        />
        {masFotos.length > 0 && (
          <ul className="mx-auto mt-4 grid max-w-[420px] grid-cols-4 gap-3">
            {masFotos.map((foto, i) => (
              <li key={foto}>
                <CartaImagen
                  nombre={`${carta.nombre}, foto ${i + 2}`}
                  slug={carta.slug}
                  fotos={[foto]}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="text-[15px] text-muted">{carta.edicion}</p>
        <h1 className="mt-1 text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
          {carta.nombre}
        </h1>
        <div className="mt-4 flex items-center gap-3">
          <span className="text-[28px] font-semibold">
            {formatoMXN(carta.precioCentavos)}
          </span>
          <Disponibilidad cantidad={carta.cantidad} />
        </div>

        <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 rounded-[22px] bg-surface p-6 text-[15px]">
          <div>
            <dt className="text-[13px] text-muted">Estado</dt>
            <dd>{carta.estado}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Idioma</dt>
            <dd>{carta.idioma}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Rareza</dt>
            <dd>{carta.rareza}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-muted">Edición</dt>
            <dd>{carta.edicion}</dd>
          </div>
        </dl>

        {carta.descripcion && (
          <p className="mt-8 text-[17px] leading-relaxed whitespace-pre-line text-[#c7c7cc]">
            {carta.descripcion}
          </p>
        )}
      </div>
    </article>
  );
}
