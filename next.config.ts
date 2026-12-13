import type { NextConfig } from "next";

// Solo en `next dev`: el servidor de desarrollo acepta peticiones desde un
// túnel de Cloudflare (*.trycloudflare.com) para la prueba pública con
// Mercado Pago. En producción no se agrega nada.
const desarrollo = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  cacheComponents: true,
  ...(desarrollo && { allowedDevOrigins: ["*.trycloudflare.com"] }),
  partialPrefetching: true,
  experimental: {
    // Solo afecta a `next dev`: por defecto Next reusa las respuestas de fetch
    // (incluso no-store) cuando la página se vuelve a pintar por un cambio de
    // código. Eso hacía que el log repitiera "confirmar_pago=pagado" sin
    // llamar de verdad a la base. Apagado: cada línea del log es una llamada real.
    serverComponentsHmrCache: false,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
