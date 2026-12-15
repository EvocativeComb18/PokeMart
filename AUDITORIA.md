# Auditoría de seguridad de todo el repositorio

Fecha: 2026-12-15. Rama `paso7-admin`. La hizo un agente independiente
**de solo lectura** sobre todo el repositorio (no solo un diff): no modificó
nada, no leyó `.env.local` y no tocó Supabase, Mercado Pago ni Resend.

Lo que corrió:
- `npx tsc --noEmit` y `npx eslint src`: sin errores.
- `npm audit --omit=dev`: **0 vulnerabilidades** en 33 dependencias de producción (next 16.4.6, @supabase/ssr 0.12.7, supabase-js 2.119.2).
- Las pruebas locales: todas OK.

Las correcciones las hice yo después (columna "Estado").

**Resultado: ningún hallazgo crítico ni alto.** Hay 5 de gravedad media, 5 baja y 6 informativos.

## Hallazgos y qué se hizo

| # | Gravedad | Hallazgo | Estado |
|---|---|---|---|
| M1 | Media | La cookie de sesión de Supabase se podía leer desde JavaScript (`httpOnly: false`), no llevaba `secure` y duraba 400 días (valores por defecto de @supabase/ssr). Con la CSP en `'unsafe-inline'`, un XSS futuro podría robar la sesión del admin | **Corregido:** `httpOnly`, `secure` en producción, `sameSite=lax` y 7 días, en `src/lib/supabase/server.ts` y `src/proxy.ts`. El navegador no usa Supabase directo (`client.ts` no se importa) |
| M2 | Media | Login sin límite de intentos: Supabase ve la IP de Vercel, no la del atacante, así que su límite es compartido. Permite fuerza bruta repartida y bloquear al admin | **Corregido en parte:** cubeta `login` (10 intentos cada 15 min por IP; falla cerrado en producción). **Te toca:** activar la protección de contraseñas filtradas y MFA, y apagar el registro público en Supabase (`PRODUCCION.md` §1) |
| M3 | Media | "Completar pago" era pública, sin límite, y cada llamada consulta a Mercado Pago: un bucle podía gastar la cuota del token de la tienda | **Corregido:** cubeta `completar` (10 por minuto por IP) |
| M4 | Media | `service_role` conservaba todos los permisos sobre `public.admins` (0001 solo los quitó a `anon` y `authenticated`): con la llave secreta se podía insertar un admin | **Corregido en la 0010 (SIN APLICAR):** `revoke all on table public.admins from service_role` y la prueba 9 de `0010_prueba.sql`. El servidor nunca lee esa tabla (`is_admin()` es security definer) |
| M5 | Media | Sin la 0010 aplicada, el límite por IP no funciona; en producción el checkout quedaría cerrado. Aun aplicado, 5 pedidos por IP cada 10 min no frena a un bot con muchas IPs | **Pendiente:** aplicar la 0010 antes de lanzar (`PRODUCCION.md` §1.1). A futuro: tope de piezas apartadas o un captcha (Turnstile) en el checkout |
| B1 | Baja | El uuid del pedido es la única credencial: la cookie `pokemart_pedido` no agrega seguridad (el cliente controla sus cookies). Con el uuid se ve el pedido (sin datos personales), se puede "Completar pago" y cancelar uno pendiente | **Dudoso, sin cambiar:** adivinar un uuid v4 no es viable. Opciones: firmar la cookie con HMAC, o limitar el detalle público a N días |
| B2 | Baja | El proxy pedía la página 404 usando el Host de la petición (SSRF limitada fuera de Vercel) y sin límite | **Corregido en parte:** en Vercel la URL sale de `NEXT_PUBLIC_SITE_URL`. Sin límite propio (lo cubre la consulta barata a Supabase) |
| B3 | Baja | El webhook acepta dos variantes de `data.id` y no tiene tolerancia de tiempo (un aviso viejo se puede repetir, sin efecto: `confirmar_pago` es idempotente) | **Pendiente:** dejar una sola variante tras la prueba real con el webhook |
| B4 | Baja | `serverActions.bodySizeLimit: "4.5mb"` aplica a todas las Server Actions públicas | **Pendiente:** mover la subida de fotos a un Route Handler solo para admin (o subir con URL firmada) y bajar el límite general |
| B5 | Baja | Fuera de Vercel, la IP sale de `x-forwarded-for`, que el cliente puede inventar | **Documentado** (`src/lib/limite-ip.ts`); solo importa si se cambia de hosting |
| I1 | Info | CSP con `'unsafe-inline'` en scripts (necesario con cacheComponents) | Aceptado; M1 reduce su impacto |
| I2 | Info | En las vistas previas de Vercel `NODE_ENV` es `production` y `CORREO_REDIRIGIR_A` se ignoraba: los correos de prueba saldrían a direcciones reales | **Corregido:** solo se ignora con `VERCEL_ENV=production` (o `NODE_ENV=production` fuera de Vercel) |
| I3 | Info | El plazo de conservación de los datos de pedidos sigue "Pendiente" y no hay proceso para borrarlos o anonimizarlos (LFPDPPP) | **Pendiente legal:** 0011 con `anonimizar_pedido` y depuración programada (ver `docs/plan-limite-ip-y-admin.md`) |
| I4 | Info | `.env.local` tiene permisos 644 en tu Mac (lo pueden leer otros usuarios del equipo) | **Te toca:** `chmod 600 .env.local` (yo no toco ese archivo) |
| I5 | Info | Posible EXECUTE por defecto para anon en funciones sin datos (`productos_actualizar_updated_at`) | Inofensivo; revisar con `has_function_privilege` al aplicar la 0010 |
| I6 | Info | Los registros llevan uuids de pedido e ids de orden (sin datos personales) | Aceptado; ver B1 |

## Verificado sin hallazgos

- **Acciones del panel:** `verificarAdmin()` va primero, antes de leer el formulario. La validación es igual a los CHECK de la base, los mensajes son fijos, y RLS y las funciones `admin_*` vuelven a revisar `is_admin()`.
- **Fotos:** el formato se decide por los primeros bytes, con nombre uuid. Nunca SVG.
- **Páginas de /admin:** `requireAdmin()` en el layout y en cada página. Un usuario sin rol admin recibe 404.
- **Acciones públicas:** cotizar, crear pedido, consultar estado, login y logout tienen validación en el servidor y límites. El `next` del login es seguro. Las Server Actions revisan el Origin, así que no hay CSRF.
- **Webhook:** HMAC con comparación en tiempo constante antes de hacer nada; 401 sin firma; tope de tamaño; consulta la orden con el token propio; `confirmar_pago` es idempotente y revisa monto, moneda y orden.
- **Sin redirección abierta:** el enlace de pago se valida con la misma regla en TypeScript y en SQL.
- **service_role:** solo `src/lib/pedidos/pedidos.ts` y `src/lib/limite-ip.ts`, ambos `server-only`. Ninguna ruta pública devuelve datos personales.
- **Registros:** solo códigos e ids; nada de respuestas de Mercado Pago ni de Resend.
- **Secretos:** `.env.local` nunca estuvo en git. En 83 commits no hay llaves reales (se buscaron `sb_secret_`, `APP_USR-`, `re_`, `eyJ`, `PRIVATE KEY` y otros).
- **Cabeceras:** CSP, `frame-ancestors 'none'`, nosniff, Referrer-Policy, Permissions-Policy, HSTS en producción y sin `X-Powered-By`.
- **Cookie `pokemart_pedido`:** httpOnly, lax, secure en producción y 1 hora.
- **SQL:** todas las funciones `security definer` tienen `search_path = ''`. RLS en todas las tablas. Nadie escribe directo en pedidos, eventos ni límites. Storage: solo un admin sube, lista o borra.
- **Catálogo y correos:** el texto del usuario nunca entra en filtros crudos y todo el HTML de los correos va escapado.

## Qué ve un anónimo en cada ruta

| Ruta | Qué ve o puede hacer |
|---|---|
| `/`, `/catalogo` | Productos activos (nombre, precio, stock, fotos); 48 por página |
| `/catalogo/[slug]` | Detalle de un producto activo; si no existe o está inactivo, **404 real** |
| `/carrito`, `/checkout` | Su carrito y formulario; el aviso del pedido pendiente solo si su cookie apunta a uno (número y minutos, sin datos personales) |
| `/checkout/resultado?pedido=<uuid>` | Número, productos, total y estado (sin nombre, correo, teléfono ni dirección). Un pedido ajeno solo con su uuid (B1) |
| `/login` | Formulario (noindex) con límite de intentos |
| `/admin/**` | Redirige a `/login`; con sesión sin rol admin, 404 |
| `/privacidad`, `/terminos` | Borradores (noindex) |
| `/robots.txt`, `/sitemap.xml` | Reglas y productos activos |
| `POST /api/mercadopago/webhook` | Sin firma válida: 401 |
