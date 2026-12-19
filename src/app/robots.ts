import type { MetadataRoute } from "next";
import { urlPublicaSitio } from "@/config/marca";

// robots.txt: el catálogo se puede indexar; nada privado ni de pago.
export default function robots(): MetadataRoute.Robots {
  // Solo NEXT_PUBLIC_SITE_URL (sin sitemap si falta).
  const sitio = urlPublicaSitio();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/cuenta", "/login", "/checkout", "/carrito", "/api"],
      },
    ],
    ...(sitio ? { sitemap: `${sitio}/sitemap.xml` } : {}),
  };
}
