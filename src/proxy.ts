import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

// Corre antes de cada página:
// 1. Renueva la sesión de Supabase en las cookies.
// 2. Filtro rápido: si no hay sesión y la ruta es /admin, manda a /login.
// 3. 404 REAL para /catalogo/<slug> inexistente o inactivo: con
//    cacheComponents la página de detalle se manda por partes (streaming) y
//    su notFound() ya no puede cambiar el código (sale 200). Aquí se revisa
//    antes, con la llave pública (RLS: solo productos activos). Si la
//    consulta falla, se deja pasar (la página muestra "no disponible").
// NO decide si alguien es admin; eso lo hace requireAdmin() en el servidor.
export async function proxy(request: NextRequest) {
  const { url, anonKey } = supabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
  // Cookie de sesión: httpOnly (el JavaScript de la página no la lee; el
  // navegador no usa Supabase directo), secure en producción, lax y 7 días.
  cookieOptions: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 7,
  },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value),
        );
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
        // Evita que un CDN guarde en caché la sesión de un usuario.
        Object.entries(headers).forEach(([key, value]) =>
          response.headers.set(key, value),
        );
      },
    },
  });

  // Debe llamarse aquí, antes de responder, para que la renovación se guarde.
  const { data } = await supabase.auth.getClaims();

  const { pathname, search } = request.nextUrl;

  const detalle = /^\/catalogo\/([^/]+)\/?$/.exec(pathname);
  if (detalle && detalle[1] !== "no-disponible" && !(await productoActivoExiste(detalle[1], url, anonKey))) {
    // NextResponse.rewrite no respeta un código distinto de 200, así que se
    // pide la página "no disponible" al propio sitio y se responde con 404.
    // En Vercel, el origen sale de NEXT_PUBLIC_SITE_URL (no del Host que
    // manda el cliente); en local, de la propia petición.
    const destino = request.nextUrl.clone();
    if (process.env.VERCEL === "1") {
      try {
        const base = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
        destino.protocol = base.protocol;
        destino.host = base.host;
      } catch {
        return response;
      }
    }
    destino.pathname = "/catalogo/no-disponible";
    destino.search = "";
    try {
      const pagina = await fetch(destino, { cache: "no-store", signal: AbortSignal.timeout(5000) });
      const r404 = new NextResponse(pagina.body, {
        status: 404,
        headers: { "content-type": pagina.headers.get("content-type") ?? "text/html; charset=utf-8" },
      });
      response.cookies.getAll().forEach((c) => r404.cookies.set(c));
      return r404;
    } catch {
      // Si no se pudo, la página de detalle muestra "no disponible" (con 200).
      return response;
    }
  }
  // /cuenta (verificación en dos pasos del panel) también exige sesión.
  const isAdminRoute =
    pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/cuenta" || pathname.startsWith("/cuenta/");

  // La subida de fotos es una API (la llama fetch): sin sesión responde 401
  // en JSON en vez de redirigir a /login. La ruta igual revisa origen y
  // admin por su cuenta.
  if (pathname === "/admin/fotos/subir" && !data?.claims) {
    const r401 = NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401, headers: { "Cache-Control": "no-store" } });
    response.cookies.getAll().forEach((c) => r401.cookies.set(c));
    return r401;
  }

  if (isAdminRoute && !data?.claims) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.search = "";
    loginUrl.searchParams.set("next", pathname + search);
    const redirect = NextResponse.redirect(loginUrl);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  return response;
}

// Igual que el CHECK de slug en 0002_productos.sql.
const SLUG_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// true si existe un producto ACTIVO con ese slug; también true si no se pudo
// consultar (no se inventa un 404 por un fallo de red).
async function productoActivoExiste(slugCrudo: string, url: string, anonKey: string): Promise<boolean> {
  let slug: string;
  try {
    slug = decodeURIComponent(slugCrudo);
  } catch {
    return false;
  }
  if (slug.length > 120 || !SLUG_VALIDO.test(slug)) return false;
  try {
    const r = await fetch(
      `${url}/rest/v1/productos?select=id&activa=eq.true&slug=eq.${encodeURIComponent(slug)}&limit=1`,
      { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }, cache: "no-store", signal: AbortSignal.timeout(3000) },
    );
    if (!r.ok) return true;
    const filas = (await r.json()) as unknown[];
    return Array.isArray(filas) && filas.length > 0;
  } catch {
    return true;
  }
}

export const config = {
  matcher: [
    // Todo menos archivos estáticos, imágenes y el webhook de Mercado Pago
    // (no usa sesión: se protege con su propia firma).
    "/((?!_next/static|_next/image|favicon.ico|api/mercadopago/webhook|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif)$).*)",
  ],
};
