import type { MetadataRoute } from "next";

// robots.txt: el catálogo se puede indexar; nada privado ni de pago.
export default function robots(): MetadataRoute.Robots {
  const sitio = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/login", "/checkout", "/carrito", "/api"],
      },
    ],
    ...(sitio && /^https?:\/\//.test(sitio) ? { sitemap: `${sitio}/sitemap.xml` } : {}),
  };
}
