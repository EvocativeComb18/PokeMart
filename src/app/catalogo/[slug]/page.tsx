import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BotonAgregar } from "@/components/carrito/boton-agregar";
import { ProductoImagen } from "@/components/producto-imagen";
import { Disponibilidad } from "@/components/catalogo/disponibilidad";
import { CONTENEDOR } from "@/components/contenedor";
import { obtenerProductoPorSlug } from "@/lib/catalogo";
import { formatoMXN } from "@/lib/dinero";
import { esFotoValida } from "@/lib/fotos";
import { MARCA, tituloPagina } from "@/config/marca";

export async function generateMetadata({
  params,
}: PageProps<"/catalogo/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const producto = await obtenerProductoPorSlug(slug);
  if (!producto) return { title: tituloPagina("Producto no encontrado") };
  const titulo = tituloPagina(`${producto.nombre} · ${producto.edicion}`);
  const descripcion =
    producto.tipo === "producto_sellado"
      ? `${producto.nombre}, producto sellado de ${producto.edicion} en ${producto.idioma}. ${formatoMXN(producto.precioCentavos)} MXN.`
      : `${producto.nombre} (${producto.edicion}), carta suelta en estado ${producto.estado}, ${producto.idioma}. ${formatoMXN(producto.precioCentavos)} MXN.`;
  // Imagen para compartir: solo una foto válida (local o del Storage).
  const foto = producto.fotos.find(esFotoValida);
  return {
    title: titulo,
    description: descripcion,
    alternates: { canonical: `/catalogo/${producto.slug}` },
    openGraph: {
      type: "website",
      locale: "es_MX",
      siteName: MARCA.nombre,
      title: titulo,
      description: descripcion,
      url: `/catalogo/${producto.slug}`,
      ...(foto ? { images: [{ url: foto, alt: producto.nombre }] } : {}),
    },
  };
}

// El slug viene de la URL (dato de la petición): se lee dentro de <Suspense>.
export default function ProductoPage({ params }: PageProps<"/catalogo/[slug]">) {
  return (
    <div className={`pt-8 ${CONTENEDOR}`}>
      <Link href="/catalogo" className="text-[15px] text-accent hover:underline">
        ← Catálogo
      </Link>
      <Suspense fallback={<p className="mt-8 text-muted" role="status">Cargando producto…</p>}>
        <Detalle params={params} />
      </Suspense>
    </div>
  );
}

async function Detalle({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const producto = await obtenerProductoPorSlug(slug);
  // No existe o está inactivo (la capa de datos solo devuelve activas).
  if (!producto) notFound();

  const [, ...masFotos] = producto.fotos;

  return (
    <article className="mt-6 grid gap-10 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <ProductoImagen
          nombre={producto.nombre}
          slug={producto.slug}
          tipo={producto.tipo}
          fotos={producto.fotos}
          sizes="(min-width: 768px) 420px, 100vw"
          prioridad
          className="mx-auto max-w-[420px] shadow-[0_40px_80px_rgba(0,0,0,.7)]"
        />
        {masFotos.length > 0 && (
          <ul className="mx-auto mt-4 grid max-w-[420px] grid-cols-4 gap-3">
            {masFotos.map((foto, i) => (
              <li key={foto}>
                <ProductoImagen
                  nombre={`${producto.nombre}, foto ${i + 2}`}
                  slug={producto.slug}
                  tipo={producto.tipo}
                  fotos={[foto]}
                  sizes="100px"
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="text-[15px] text-muted">
          {producto.tipo === "producto_sellado" ? "Producto sellado" : "Carta suelta"} ·{" "}
          {producto.edicion}
        </p>
        <h1 className="mt-1 text-[clamp(32px,4.5vw,48px)] leading-[1.1] font-bold tracking-[-0.03em]">
          {producto.nombre}
        </h1>
        <div className="mt-4 flex items-center gap-3">
          <span className="text-[28px] font-semibold">
            {formatoMXN(producto.precioCentavos)}
          </span>
          <Disponibilidad cantidad={producto.cantidad} />
        </div>

        <BotonAgregar id={producto.id} stock={producto.cantidad} />

        <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 rounded-[22px] bg-surface p-6 text-[15px]">
          {producto.tipo === "producto_sellado" ? (
            <Dato titulo="Tipo" valor="Producto sellado" />
          ) : (
            <>
              <Dato titulo="Estado" valor={producto.estado} />
              <Dato titulo="Rareza" valor={producto.rareza} />
            </>
          )}
          <Dato titulo="Idioma" valor={producto.idioma} />
          <Dato titulo="Edición" valor={producto.edicion} />
        </dl>

        {producto.descripcion && (
          <p className="mt-8 text-[17px] leading-relaxed whitespace-pre-line text-[#c7c7cc]">
            {producto.descripcion}
          </p>
        )}
      </div>
    </article>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{titulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}
