import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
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
