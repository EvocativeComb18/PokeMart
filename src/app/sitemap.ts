import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { listarProductosParaSitemap } from "@/lib/catalogo/sitemap";

// sitemap.xml: inicio, catálogo, páginas legales y cada producto ACTIVO.
// Nunca admin, login, checkout, carrito ni api.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await connection();
  const sitio = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(sitio)) return [];
  const fijas: MetadataRoute.Sitemap = [
    { url: `${sitio}/`, changeFrequency: "weekly", priority: 1 },
    { url: `${sitio}/catalogo`, changeFrequency: "daily", priority: 0.9 },
    { url: `${sitio}/terminos`, changeFrequency: "yearly", priority: 0.2 },
    { url: `${sitio}/privacidad`, changeFrequency: "yearly", priority: 0.2 },
  ];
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
