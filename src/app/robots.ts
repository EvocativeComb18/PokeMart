import type { MetadataRoute } from "next";
import { urlPublicaSitio } from "@/config/marca";

// robots.txt: el catálogo se puede indexar; nada privado ni de pago.
export default function robots(): MetadataRoute.Robots {
  // NEXT_PUBLIC_SITE_URL o, si falta, el dominio de src/config/marca.ts.
  const sitio = urlPublicaSitio();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/login", "/checkout", "/carrito", "/api"],
      },
    ],
    ...(sitio ? { sitemap: `${sitio}/sitemap.xml` } : {}),
  };
}
