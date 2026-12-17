import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { urlPublicaSitio } from "@/config/marca";
import { datosPendientes } from "@/config/negocio";
import { listarProductosParaSitemap } from "@/lib/catalogo/sitemap";

// sitemap.xml: inicio, catálogo, páginas legales y cada producto ACTIVO.
// Nunca admin, login, checkout, carrito ni api.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  // NEXT_PUBLIC_SITE_URL o, si falta, el dominio de src/config/marca.ts.
  const sitio = urlPublicaSitio();
  if (!sitio) return [];
  const fijas: MetadataRoute.Sitemap = [
    { url: `${sitio}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${sitio}/catalogo`, changeFrequency: "daily", priority: 0.9 },
  ];
  // Páginas informativas: solo cuando ya no tienen datos pendientes (mientras
  // tanto llevan noindex). /terminos y /privacidad: se agregan cuando dejen
  // de ser borrador (decisión de Fernando).
  if (datosPendientes().length === 0) {
    fijas.push(
      { url: `${sitio}/envios-y-devoluciones`, changeFrequency: "monthly", priority: 0.4 },
      { url: `${sitio}/preguntas-frecuentes`, changeFrequency: "monthly", priority: 0.4 },
    );
  }
  let productos: { slug: string; actualizado: string }[] = [];
  try {
    productos = await listarProductosParaSitemap();
  } catch {
    productos = [];
  }
  return [
    ...fijas,
    ...productos.map((p) => ({
      url: `${sitio}/catalogo/${p.slug}`,
      lastModified: p.actualizado,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
  ];
}
