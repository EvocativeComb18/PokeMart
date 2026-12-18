#!/bin/sh
# Prueba de humo de un despliegue: SOLO LECTURA.
#   sh pruebas/humo-produccion.sh https://pokemart.com.mx
#   sh pruebas/humo-produccion.sh http://localhost:3100   (local con next start)
#
# Qué hace: unas cuantas peticiones con curl y revisa códigos y cabeceras.
# - SIN compras, SIN escrituras: los dos POST van sin firma y sin sesión, así
#   que la tienda los rechaza antes de tocar nada.
# - SIN datos personales en la salida: solo imprime la ruta, el código HTTP y
#   OK o FALLA. Nunca imprime cuerpos de respuesta.
# - /checkout/resultado se consulta con un uuid inventado (no existe).
# Sale con código 1 si hay alguna FALLA.

set -u
BASE="${1:-}"
case "$BASE" in
  http://*|https://*) ;;
  *) echo "Uso: sh pruebas/humo-produccion.sh https://tu-dominio"; exit 2 ;;
esac
BASE="${BASE%/}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fallas=0
ok() { printf 'OK     %s\n' "$1"; }
falla() { printf 'FALLA  %s\n' "$1"; fallas=$((fallas + 1)); }

# Pide una URL. Guarda cabeceras y cuerpo en archivos temporales (que nunca se
# imprimen) y devuelve el código HTTP. Sin seguir redirecciones.
pedir() { # metodo ruta [datos]
: > "$TMP/cuerpo"; : > "$TMP/cabeceras"
  datos="${3:-}"
  [ -n "$datos" ] || datos='{}'
  if [ "$1" = "POST" ]; then
    curl -s -o "$TMP/cuerpo" -D "$TMP/cabeceras" -w '%{http_code}' --max-time 30 \
      -X POST -H 'Content-Type: application/json' --data "$datos" "$BASE$2"
  else
    curl -s -o "$TMP/cuerpo" -D "$TMP/cabeceras" -w '%{http_code}' --max-time 30 "$BASE$2"
  fi
}
cabecera() { grep -i "^$1:" "$TMP/cabeceras" | head -1 | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; }

echo "Prueba de humo (solo lectura) contra $BASE"

# 1. Páginas públicas.
for ruta in / /catalogo; do
  c=$(pedir GET "$ruta")
  [ "$c" = "200" ] && ok "GET $ruta -> $c" || falla "GET $ruta -> $c (se esperaba 200)"
done

# 2. robots.txt y sitemap.xml.
c=$(pedir GET /robots.txt)
if [ "$c" = "200" ] && grep -qi "user-agent" "$TMP/cuerpo"; then ok "GET /robots.txt -> $c"; else falla "GET /robots.txt -> $c (se esperaba 200 con User-agent)"; fi
grep -qi "disallow: /admin" "$TMP/cuerpo" && ok "robots.txt bloquea /admin" || falla "robots.txt no bloquea /admin"
c=$(pedir GET /sitemap.xml)
if [ "$c" = "200" ] && grep -q "<urlset" "$TMP/cuerpo" && grep -q "<loc>" "$TMP/cuerpo"; then ok "GET /sitemap.xml -> $c"; else falla "GET /sitemap.xml -> $c (se esperaba 200 con <urlset> y al menos un <loc>; ¿falta NEXT_PUBLIC_SITE_URL?)"; fi
grep -q "/admin\|/checkout\|/carrito" "$TMP/cuerpo" && falla "sitemap.xml incluye rutas privadas" || ok "sitemap.xml sin rutas privadas"

# 3. Cabeceras de seguridad (en /).
pedir GET / >/dev/null
csp=$(cabecera content-security-policy)
[ -n "$csp" ] && ok "CSP presente" || falla "sin Content-Security-Policy"
[ "$(cabecera x-content-type-options)" = "nosniff" ] && ok "X-Content-Type-Options: nosniff" || falla "falta X-Content-Type-Options: nosniff"
if [ "$(cabecera x-frame-options)" = "DENY" ] || printf '%s' "$csp" | grep -q "frame-ancestors 'none'"; then
  ok "protección contra iframes (X-Frame-Options DENY / frame-ancestors 'none')"
else
  falla "sin protección contra iframes"
fi
[ -z "$(cabecera x-powered-by)" ] && ok "sin X-Powered-By" || falla "responde X-Powered-By"
case "$BASE" in
  https://*) [ -n "$(cabecera strict-transport-security)" ] && ok "HSTS presente (https)" || falla "sin Strict-Transport-Security en https" ;;
  *) ok "HSTS: no aplica (http local)" ;;
esac

# 4. /admin sin sesión: nunca 200 (redirige a /login o 404).
c=$(pedir GET /admin)
case "$c" in
  307|308|302|303)
    case "$(cabecera location)" in
      */login*) ok "GET /admin sin sesión -> $c a /login" ;;
      *) falla "GET /admin sin sesión -> $c a otra página" ;;
    esac ;;
  404) ok "GET /admin sin sesión -> 404" ;;
  *) falla "GET /admin sin sesión -> $c (no debe ser 200)" ;;
esac

# 5. Webhook de Mercado Pago sin firma: 401 o 400, nunca 200 ni 500.
c=$(pedir POST "/api/mercadopago/webhook?data.id=ORD01PRUEBAHUMO&type=order" '{"type":"order","data":{"id":"ORD01PRUEBAHUMO"}}')
case "$c" in
  401|400) ok "POST webhook sin firma -> $c" ;;
  500) falla "POST webhook sin firma -> 500 (¿falta MERCADOPAGO_WEBHOOK_SECRET?)" ;;
  *) falla "POST webhook sin firma -> $c (se esperaba 401 o 400)" ;;
esac

# 6. Subida de fotos sin sesión: 401, 403 o 404.
c=$(pedir POST /admin/fotos/subir '{}')
case "$c" in
  401|403|404) ok "POST /admin/fotos/subir sin sesión -> $c" ;;
  *) falla "POST /admin/fotos/subir sin sesión -> $c (se esperaba 401, 403 o 404)" ;;
esac

# 7. Resultado de pago con un pedido inventado: sin datos.
c=$(pedir GET "/checkout/resultado?pedido=00000000-0000-4000-8000-000000000000")
case "$c" in
  200|404)
    if grep -q "No pudimos identificar este pago" "$TMP/cuerpo" \
       && ! grep -Eqi "Pedido #(<!-- -->)?[0-9]|colonia|calle y n" "$TMP/cuerpo"; then
      ok "GET /checkout/resultado con uuid inventado -> $c, sin datos de ningún pedido"
    else
      falla "GET /checkout/resultado con uuid inventado -> $c: no muestra el mensaje esperado o parece mostrar datos"
    fi ;;
  *) falla "GET /checkout/resultado con uuid inventado -> $c" ;;
esac

echo "Resultado: $fallas FALLA(S)"
[ "$fallas" -eq 0 ]
