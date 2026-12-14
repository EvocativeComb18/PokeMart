import type { NextConfig } from "next";

// Solo en `next dev`: el servidor de desarrollo acepta peticiones desde un
// túnel de Cloudflare (*.trycloudflare.com) para la prueba pública con
// Mercado Pago. En producción no se agrega nada.
const desarrollo = process.env.NODE_ENV === "development";

// Fotos de productos subidas desde el panel: SOLO el bucket "productos" del
// proyecto de Supabase configurado (ver src/lib/fotos.ts).
function patronFotosSupabase(): URL[] {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    if (url.protocol !== "https:") return [];
    return [new URL(`${url.origin}/storage/v1/object/public/productos/**`)];
  } catch {
    return [];
  }
}

const nextConfig: NextConfig = {
  cacheComponents: true,
  images: { remotePatterns: patronFotosSupabase() },
  ...(desarrollo && { allowedDevOrigins: ["*.trycloudflare.com"] }),
  partialPrefetching: true,
  experimental: {
    // Solo afecta a `next dev`: por defecto Next reusa las respuestas de fetch
    // (incluso no-store) cuando la página se vuelve a pintar por un cambio de
    // código. Eso hacía que el log repitiera "confirmar_pago=pagado" sin
    // llamar de verdad a la base. Apagado: cada línea del log es una llamada real.
    serverComponentsHmrCache: false,
    // Subir fotos desde el panel (máximo 4 MB por foto, más el formulario).
    // Vercel corta en 4.5 MB. OJO: este límite aplica a TODAS las Server
    // Actions (también las públicas); el límite por IP sigue pendiente.
    serverActions: { bodySizeLimit: "4.5mb" },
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
