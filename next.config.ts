import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

// Solo en `next dev`: el servidor de desarrollo acepta peticiones desde un
// túnel de Cloudflare (*.trycloudflare.com) para la prueba pública con
// Mercado Pago, y desde las IP de ESTA Mac en la red local (para abrir la
// tienda en el celular con `npm run dev -- -H 0.0.0.0`; ver
// docs/probar-en-celular.md). En producción no se agrega nada.
const desarrollo = process.env.NODE_ENV === "development";

// IPv4 privadas de esta Mac (Wi-Fi o cable): 10.x, 172.16-31.x y 192.168.x.
// Solo esas exactas, no rangos enteros: el celular abre http://<IP de la
// Mac>:3000 y Next compara contra esa IP.
function ipsLocales(): string[] {
  const privada = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  return Object.values(networkInterfaces())
    .flat()
    .filter((i): i is NonNullable<typeof i> => !!i && i.family === "IPv4" && !i.internal && privada.test(i.address))
    .map((i) => i.address);
}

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

// ── Cabeceras de seguridad ─────────────────────────────────────────────
// CSP: scripts y estilos solo del propio sitio. 'unsafe-inline' en scripts es
// necesario porque Next.js mete scripts en línea para hidratar la página (la
// alternativa, nonces, obliga a renderizar todo dinámico y choca con
// cacheComponents). En desarrollo además 'unsafe-eval' y websockets (recarga
// en caliente). Imágenes: propias, data:, blob: y el Storage de Supabase.
// form-action incluye Mercado Pago: sin JavaScript, el checkout es un POST
// normal que termina redirigiendo a su página de pago.
// Ningún sitio puede meter la tienda en un iframe (frame-ancestors 'none').
function origenSupabase(): string {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "https:" ? url.origin : "";
  } catch {
    return "";
  }
}

function cabecerasSeguridad() {
  const supabase = origenSupabase();
  const mercadoPago = "https://*.mercadopago.com https://*.mercadopago.com.mx https://mercadopago.com https://mercadopago.com.mx";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${desarrollo ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${supabase ? ` ${supabase}` : ""}`,
    "font-src 'self' data:",
    `connect-src 'self'${desarrollo ? " ws: wss:" : ""}`,
    "frame-src 'none'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${mercadoPago}`,
    // Solo en Vercel (https). En local, `next start` sirve por http.
    ...(process.env.VERCEL ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  const lista = [
    { key: "Content-Security-Policy", value: csp },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    },
  ];
  // HSTS solo en producción (https obligatorio por 2 años, con subdominios).
  if (process.env.VERCEL_ENV === "production") {
    lista.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return lista;
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: cabecerasSeguridad() }];
  },
  cacheComponents: true,
  images: { remotePatterns: patronFotosSupabase() },
  ...(desarrollo && { allowedDevOrigins: ["*.trycloudflare.com", ...ipsLocales()] }),
  partialPrefetching: true,
  experimental: {
    // Solo afecta a `next dev`: por defecto Next reusa las respuestas de fetch
    // (incluso no-store) cuando la página se vuelve a pintar por un cambio de
    // código. Eso hacía que el log repitiera "confirmar_pago=pagado" sin
    // llamar de verdad a la base. Apagado: cada línea del log es una llamada real.
    serverComponentsHmrCache: false,
    // Límite de TODAS las Server Actions (también las públicas: checkout,
    // carrito, login). Los formularios más grandes (producto del panel, con
    // descripción de 2000 caracteres) pesan unos pocos KB. Las fotos ya NO
    // pasan por aquí: van por el Route Handler solo para admin
    // POST /admin/fotos/subir, con su propio límite de 4 MB
    // (src/lib/admin/subida-foto-http.ts). Auditoría, hallazgo B4.
    serverActions: { bodySizeLimit: "128kb" },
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
