# Proyecto: Tienda de cartas Pokémon (fase 1)

## Qué es
**PokeMart**: tienda en línea de un solo vendedor (cliente: Javi). Tienda independiente: el pie aclara que no está afiliada ni respaldada por The Pokémon Company ni Nintendo, y el emblema (`src/components/emblema.tsx`) es original: no usar ni imitar logotipos, símbolos, personajes ni arte de Pokémon o Nintendo. Estilo Apple: fondo oscuro, cartas al frente. Sitio en español (MX), moneda MXN.

## Stack
Next.js (App Router) + TypeScript + Tailwind, Supabase (Postgres, Auth, Storage), Mercado Pago Checkout Pro, Vercel.

## Alcance fase 1 (no agregar nada más)
Catálogo con filtros, detalle de carta, carrito, pago con Mercado Pago, panel admin (cartas y pedidos), envío con tarifa fija, correos de pedido, páginas legales.
Fuera de alcance: otros vendedores, comisiones, verificación de vendedores, precios automáticos, guías de envío automáticas.

## Estado actual: Fase 1, cimientos
- Paso 1 terminado: proyecto Next.js y home.
- Paso 2 terminado: Supabase conectado, login y protección de /admin (solo admins, con `requireAdmin()` y la tabla `admins`).
- Paso 3 terminado: catálogo público (/catalogo y /catalogo/[slug]) con filtros, búsqueda sin acentos y orden. Maneja dos tipos de producto: carta suelta y producto sellado. Lee de Supabase (`public.productos`, migración `0002_productos.sql` ya corrida en desarrollo). En desarrollo la tabla tiene los 4 productos reales (precio e idioma provisionales) y 11 ejemplos marcados con [EJEMPLO]. Probado con la llave pública: no ve inactivos y no puede insertar, editar ni borrar.
- Paso 4 terminado (en main): carrito en el navegador (localStorage, solo ids y cantidades), botón "Agregar al carrito", página /carrito y contador en la barra. Precios, subtotal, envío y total los calcula el servidor (`src/lib/carrito/cotizar.ts`, Server Action `cotizarCarrito`).
- Paso 5 terminado en la rama `paso5-pedidos` (falta que Fernando lo pruebe y haga merge a main): pedidos y pago con **Mercado Pago Checkout Pro vía la API de Orders** (`POST /v1/orders`, `GET /v1/orders/{id}`). No se usa la API de Preferences.
  - Base: `0003_pedidos.sql` (corrida en desarrollo, pruebas OK) con `pedidos` y `pedido_items` (precios congelados), stock atómico (`crear_pedido`), liberación perezosa de vencidos, `confirmar_pago` idempotente y RLS (solo admins leen; nadie escribe directo; service_role solo lee y ejecuta las funciones). `0004_confirmar_pago_reversos.sql` (corrida en desarrollo): ids de Mercado Pago con letras, columna `mp_orden_id`, función `registrar_orden`, guarda `orden_distinta` y reembolsos/contracargos a revisión (`pago_revertido: <estado>`). Pruebas SQL con rollback en `supabase/pruebas/0003_pedidos_prueba.sql` (las 14 requieren la 0004).
  - Servidor: única llave secreta en `src/lib/supabase/servicio.ts` (server-only), usada solo por `src/lib/pedidos/pedidos.ts`. Errores registrados solo con código e ids (`src/lib/registro.ts`).
  - Flujo: /carrito → /checkout (Server Action `crearPedidoYPagar`: crea el pedido, crea la orden con `X-Idempotency-Key` y redirige a su `checkout_url`) → /checkout/resultado?pedido=<uuid> (consulta la orden en la API; nunca confía en el estado de la URL). Webhook en /api/mercadopago/webhook (avisos de tipo `order`, firma x-signature, consulta de la orden, idempotente). La URL del webhook se configura en el panel de Mercado Pago (evento "Order (Mercado Pago)").
  - Aprobado = orden `processed` + `accredited`, `total_paid_amount` igual al total del pedido y moneda MXN (sin moneda o con otra: revisión).
  - **Credenciales en desarrollo:** el access token es el de PRODUCCIÓN de un **usuario vendedor de prueba** de Mercado Pago (la API de Orders no acepta "credenciales de prueba"). Nunca poner en desarrollo las credenciales de producción de una cuenta real.
  - Probado sin base real ni Mercado Pago real (scripts locales con firmas de prueba, fetch falso y dependencias falsas). Falta la prueba real con URL pública.
- Paso 6 en curso en la rama `paso6-experiencia` (paso 5 ya está en main): marca PokeMart (hecho), migración 0005 (enlace de pago guardado y reclamo del correo de pago; **corrida en desarrollo el 2026-12-13** con el conector de Supabase, SQL idéntico al archivo, md5 `fd3c016d…`; pruebas 0005 17/17 OK y 0003 28/28 OK; queda registrada en `supabase_migrations` como `0005_checkout_url_y_correo`), pedido pendiente recuperable, correo de confirmación de pago, prueba pública. Plan ajustado (2026-12-13):
  - **Cookie `pokemart_pedido`** (solo el uuid; httpOnly, sameSite=lax, secure en producción, 1 hora). Aviso en /carrito y /checkout armado en el servidor: "Tienes un pedido sin pagar (#N). Vence en X minutos." con [Completar pago] (`mp_checkout_url` de la base, revisada otra vez) y [Cancelar pedido].
  - **Cancelar pedido** (solo si el id del navegador es igual al de la cookie y el pedido sigue pendiente): primero `POST /v1/orders/{id}/cancel` en Mercado Pago con `X-Idempotency-Key: cancelar-<pedido>`.
    - 200 o 404: se cancela aquí y se devuelve el stock.
    - 409: se consulta la orden y se procesa con `confirmar_pago` (procesarOrden). Ya pagada: "Tu pedido ya estaba pagado". **Pago en proceso: NO se cancela; se procesa con `confirmar_pago`** (deja el pedido pendiente) y se dice "Tu pago se está procesando". Fallida, vencida o ya cancelada: se cancela aquí.
    - **Error de red, 429 o 5xx: NO se cancela aquí.** El pedido queda pendiente y se dice "No pudimos cancelar ahora, intenta en un momento".
    - Registros: solo código HTTP e ids.
  - **Vencimiento de la orden de Mercado Pago:** se calcula desde `vence_en` del pedido guardado (minutos completos que faltan, menos un margen), nunca después. Si falta muy poco, no se crea la orden y el pedido se cancela.
  - **Mensaje de `limite_pendientes`:** con cookie de uno de esos pedidos pendientes, minutos exactos y [Completar pago]; sin cookie, "Intenta de nuevo en máximo 30 minutos" (no revela pedidos ajenos).
  - **/checkout/resultado:** [Completar pago] si el pedido sigue pendiente y no venció, solo si la URL trae su uuid.
  - **Correo de confirmación de pago** con Resend por `fetch` (sin dependencia nueva). Variables `RESEND_API_KEY`, `CORREO_REMITENTE`, `CORREO_REDIRIGIR_A` (ignorada en producción). Se envía con `pagado`, `pagado_tras_vencer` y `ya_pagado` si aún no salió: reclamar → enviar con `Idempotency-Key: pedido-pago-<id>` → marcar o liberar. Un correo fallido nunca hace fallar el webhook ni la página. Sin nombre, teléfono ni dirección. Sin configurar: no se envía y los textos no lo prometen.
  - **Prueba pública:** `allowedDevOrigins` para `*.trycloudflare.com`, solo en desarrollo.
  - **Estado al 2026-12-13 (código escrito, falta la prueba real):** cookie y aviso (`src/lib/pedidos/cookie.ts`, `src/components/checkout/aviso-pedido-pendiente.tsx`, `pedido-pendiente.tsx`), acciones Completar/Cancelar (`src/app/checkout/pendiente-acciones.ts`), lógica de cancelar (`src/lib/pedidos/cancelar.ts`), vencimiento de la orden (`vencimientoOrden` en `src/lib/mercadopago/api.ts`: minutos completos hasta `vence_en` menos 1 min; con menos de 5 no se crea), correo (`src/lib/correo/`), `allowedDevOrigins`. Probado con scripts locales (dependencias y `fetch` falsos) y con GET a /carrito, /checkout y /checkout/resultado. Sin probar con Mercado Pago real ni con Resend real. `serverActions.allowedOrigins` NO se agregó: solo si el túnel rechaza las acciones.
  - **Revisión independiente (2026-12-13), pendientes sin corregir:** (a) RESUELTO en la 0007 (sin correr); (b) si Mercado Pago cancela la orden (200) y la base falla al cancelar el pedido, el aviso sigue ofreciendo "Completar pago" hasta el siguiente intento (raro; el reintento lo resuelve con el 409); (c) RESUELTO: el correo se programa con `after()` y Resend tiene tiempo límite de 5 s; (d) `allowedDevOrigins` acepta cualquier `*.trycloudflare.com` (solo `next dev`). Corregidos: llave de cancelar por intento, sin "Completar pago" con pago en proceso/orden fallida/vista sin cargo, margen de 3 min y minutos contra la orden, texto "ya estaba cancelado".
  - **Migración 0007 CORRIDA en desarrollo (2026-12-13, md5 `647799a7…`, pruebas 6/6 OK):** `reclamar_correo_pago` solo con `estado = 'pagado'` y `requiere_revision = false`. Pruebas en `supabase/pruebas/0007_prueba.sql` (6). Las pruebas de 0005 siguen siendo válidas después de la 0007.
  - **Migración 0006 CORRIDA en desarrollo (2026-12-13, md5 `a0139210…`, pruebas 9/9 OK; 0003 28/28 y 0005 17/17 OK después). pg_cron (jobid 1) corre cada 5 min sin error.** Antes: `liberar_pedidos_vencidos` toma todos los pedidos vencidos y luego todos sus productos en orden por id (quita el posible bloqueo cruzado con `crear_pedido`) y pg_cron la corre cada 5 minutos. Pruebas en `supabase/pruebas/0006_prueba.sql` (9; no prueban dos conexiones a la vez).

- **Prueba pública:** guía paso a paso en `supabase/pruebas/GUIA-PRUEBA-PUBLICA.md`. El código registra `[webhook] firma=tal_cual|minusculas` y `[resultado/regreso] con_order_id=si|no` para resolver esos dos pendientes.
- **Propuesta (sin implementar) de límite por IP y panel admin:** `docs/plan-limite-ip-y-admin.md`.

## Estado al 2026-12-15 (rama `paso7-admin`, sin merge a main)
- **Migraciones en desarrollo:** 0001 a 0008 APLICADAS. **0009 y 0010 ESCRITAS, SIN APLICAR** (esperan la revisión de Fernando):
  - 0009: `admin_cancelar_pedido_pagado`, contador "por enviar" con `mp_estado = 'approved'`, y correo "tu pago está en proceso" (columnas `correo_proceso_*` y su reclamo). Pruebas: `supabase/pruebas/0009_prueba.sql` (15).
  - 0010: límite por IP (`limites_peticiones`, `rate_limit_check`, limpieza con pg_cron). Pruebas: `supabase/pruebas/0010_prueba.sql` (8).
  - Mientras no se apliquen: el botón "Cancelar pedido pagado" responde con error genérico, el correo en proceso no sale (el reclamo falla en silencio) y el límite por IP falla ABIERTO (registro `limite_ip/abierto` una vez por cubeta).
- **Código hecho en este bloque:** verificación con Mercado Pago antes de ofrecer o abrir "Completar pago" (caso #1094: `mp_estado` vacío con el pago en processing), correo en proceso, texto del correo en el checkout, límite por IP (`src/lib/limite-ip.ts`, variable `LIMITE_IP_SECRETO`), cabeceras de seguridad (`next.config.ts`), paginación del catálogo, 404 real de productos (proxy), páginas de error, robots/sitemap/Open Graph, `motivo_cancelacion` en el panel, `PRODUCCION.md` y `AUDITORIA.md`.
- **Pruebas locales:** `sh pruebas/todas.sh` (corre todos los archivos de `pruebas/`; 252 pruebas el 2026-12-15).
- **noindex de /terminos y /privacidad:** se quita SOLO cuando Fernando lo diga (después de completar los `[PENDIENTE]` y la revisión legal).
- **Sin confirmar todavía (falta prueba real):** qué estado deja Mercado Pago a una orden con pago rechazado (prueba B con titular OTHE; lo que vio Fernando el 2026-12-15 fue la pantalla de "pendiente", no un rechazo). No dar por cierta la causa del reintento hasta verlo en `[pagos/diagnostico] status=…`.
- **Auditoría de todo el repositorio (2026-12-15):** ver `AUDITORIA.md`. Sin hallazgos críticos ni altos. Corregidos: cookie de sesión httpOnly/secure/7 días, límite de login y de "Completar pago", `service_role` sin permisos sobre `admins` (dentro de la 0010, sin aplicar), URL del 404 en Vercel, `CORREO_REDIRIGIR_A` en vistas previas. Pendientes: aplicar 0010, MFA y contraseñas filtradas, una sola variante de firma, subida de fotos fuera de las Server Actions públicas, plazo de conservación y anonimización (LFPDPPP), firmar la cookie del pedido (dudoso).
- **Tag `paso7-ok`: NO creado.** Las pruebas locales (252), lint, typecheck y build pasan, pero las pruebas SQL de la 0009 (15) y la 0010 (9) no se pueden correr hasta aplicar esas migraciones. Crear el tag cuando pasen.
- **Riesgo abierto:** `liberar_pedidos_vencidos` cancela pedidos aunque tengan un pago en proceso (pasó con #1094). Si el pago se acredita después: `pagado_tras_vencer` (si hay piezas) o `pagado_sin_stock` (revisión y reembolso). Decidir si la liberación debe esperar a los pedidos con `mp_estado` en proceso (cambio de SQL aparte).

## Pendientes antes de lanzar
### Requisitos de lanzamiento
- **Resend con seguimiento de clics y aperturas (visto el 2026-12-15 en los 2 correos de prueba):** Resend reescribe el enlace "Ver mi pedido" (pasa por `resend-clicks.com`, con el uuid del pedido dentro) y agrega un píxel de apertura. Desactivar el seguimiento de clics y aperturas en el panel de Resend (configuración del dominio) antes de lanzar, o mencionarlo en el Aviso de privacidad.
- **Después de aplicar la 0009:** mostrar `motivo_cancelacion` en el detalle del pedido del panel (hoy no se lee porque la columna no existe hasta aplicarla) y no desplegar esta rama antes que la migración (el botón "Cancelar pedido pagado" responde con error genérico sin la 0009).
- **Reintento después de un pago rechazado:** código hecho (2026-12-15): el aviso y la página de resultado deciden por `mp_estado` (pagable / rechazado / en proceso) y ofrecen "Cancelar y volver a intentar". Falta la prueba real con titular OTHE (guía, prueba B). Contexto original: Mercado Pago NO dejó reintentar en el mismo checkout después del rechazo. Causa probable: en Orders, un cobro rechazado deja la orden en estado final (`failed`), y su `checkout_url` ya no sirve. Hoy el aviso de /carrito sigue ofreciendo "Completar pago" en ese caso (solo se oculta con `processing`/`in_process`). Propuesta (sin implementar): ocultar "Completar pago" si `mp_estado` es `failed`, `canceled` o `expired`, y mostrar "Tu pago fue rechazado. Cancela este pedido y vuelve a intentarlo con un pedido nuevo" con solo [Cancelar pedido]. Confirmar con el log `[pagos/diagnostico] status=...` de esa prueba.
- **Límite de peticiones por IP:** código hecho (crearPedidoYPagar, cotizarCarrito, /checkout/resultado, consultarEstadoPago); falta aplicar la 0010 y poner `LIMITE_IP_SECRETO` en cada ambiente.
- **Pruebas reales con URL pública** (despliegue de vista previa en Vercel o túnel), con un usuario vendedor de prueba y un comprador de prueba:
  - que llegue el webhook real (evento "Order (Mercado Pago)") y su firma coincida. El formato del texto firmado se tomó del SDK oficial de Node. **Confirmar si `data.id` (alfanumérico, "ORD01...") se firma tal cual o en minúsculas**: hoy `firma.ts` acepta los dos; dejar solo el correcto;
  - si Mercado Pago agrega `order_id` al regresar a /checkout/resultado (si no, se usa la orden guardada para `?pedido=`);
  - qué acciones de aviso llegan con reembolsos y contracargos (la documentación solo muestra `order.processed`; el webhook consulta la orden con cualquier acción);
  - si hace falta mandar `currency` al crear la orden (no está documentado; hoy no se manda y se exige MXN en la respuesta de la orden);
  - que `ticket` y `atm` sean ids válidos en `not_allowed_types` para México (confirmar con `GET /v1/payment_methods`);
  - pago aprobado con tarjeta de prueba de punta a punta; pago rechazado; orden vencida (`expiration_time` PT30M); `auto_return`.
- Producción: seguir `PRODUCCION.md` (migraciones 0001 a 0010 en orden, con verificación de cada una).
- **Correos de pedido:** el de confirmación de pago ya está (Resend, falta probarlo en real); falta el aviso de envío (va con "marcar enviado" del panel admin).
- **Páginas legales** /terminos y /privacidad: BORRADORES hechos (aviso visible de borrador y noindex), con datos `[PENDIENTE: ...]` que debe dar Javi (razón social, domicilio, correo, devoluciones, tiempos de envío, IVA/factura, paquetería, plazos de conservación) y revisión legal pendiente. Al terminarlos, quitar el aviso de borrador y el noindex (`src/components/legal.tsx`, `src/app/terminos`, `src/app/privacidad`). El Aviso de privacidad debe decir qué datos se guardan en `pedidos` (nombre, correo, teléfono, dirección), para qué y por cuánto tiempo, y que **el correo del comprador se comparte con Mercado Pago** (`payer.email` es obligatorio en Orders) **y con Resend** (proveedor del correo de confirmación).
- Producción: access token y clave de webhooks de PRODUCCIÓN de la cuenta real de Javi en Mercado Pago (solo en Vercel, nunca en desarrollo), webhook configurado en el panel con el evento "Order (Mercado Pago)", llave secreta del proyecto de producción de Supabase y `NEXT_PUBLIC_SITE_URL` con https.

### Panel admin (rama `paso7-admin`, ver PLAN-ADMIN.md e INFORME-ADMIN.md)
- **Etapa A hecha (2026-12-13):** /admin, /admin/productos (lista, nuevo, editar) con Borrador/Publicado. `verificarAdmin()` al inicio de cada Server Action y `requireAdmin()` en layout y páginas. Usa la sesión del admin (RLS de 0002), nunca service_role. Editar guarda solo si `updated_at` no cambió. Sin borrar productos (solo Borrador). Fotos: por ahora rutas locales `/productos/...`.
- **Etapa B (2026-12-14): 0008 APLICADA en desarrollo** (md5 `1ee1beda…`, pruebas 0008 26/26, 0003 28/28, 0005 17/17, 0006 9/9, 0007 6/6) y código hecho: fotos en Storage (nombre uuid, primeros bytes revisados, 5 MB, `remotePatterns`, `bodySizeLimit` 6 MB), /admin/pedidos (lista sin datos personales), /admin/pedidos/[id] (único lugar con dirección y teléfono), marcar enviado + correo de envío con `after()`, corregir guía, resolver revisión, contadores. Pruebas locales: `pruebas/admin/prueba-etapa-b.ts`. Antes decía:
  `0008_admin_pedidos_fotos.sql` (Storage `productos`, `admin_marcar_enviado` que exige `mp_estado = 'approved'`, `admin_resolver_revision`, `pedidos_eventos`, `admin_contadores`, correo de envío; además ajusta `reclamar_correo_pago` y `confirmar_pago` para que resolver una revisión no abra huecos). Pruebas en `supabase/pruebas/0008_prueba.sql` (19, sin correr nunca). Falta el código de la etapa B.
- **Huecos conocidos (sin resolver):**
  1. **Cancelar un pedido YA PAGADO con devolución de stock:** la 0009 (ESCRITA, SIN APLICAR, 2026-12-15) agrega `admin_cancelar_pedido_pagado` y el botón del panel ya existe (falla con "No pudimos hacerlo" hasta aplicarla). Antes: `cancelar_pedido_pendiente` solo cancela pedidos sin pagar; si Javi reembolsa en Mercado Pago un pedido pagado que no va a enviar, el pedido queda "pagado" (o "en revisión") y sus piezas no vuelven al inventario. Hace falta una función `admin_cancelar_pagado(pedido, nota)` con `is_admin()` que cancele, devuelva el stock (bloqueando productos en orden por id, como la 0006) y deje evento; y decidir qué pasa si después llega otro aviso de Mercado Pago.
  2. **Borrar pedidos de prueba:** `pedidos_eventos` usa `on delete restrict` y `pedido_items` también. Para borrar un pedido de prueba (y luego los productos [EJEMPLO]) hay que borrar primero sus eventos y sus items, en ese orden, con SQL revisado. No hay función para esto (a propósito: en producción no se borran pedidos).
- Pruebas: `node pruebas/correr.cjs pruebas/admin/prueba-guard-admin.ts` (60, datos falsos) y `supabase/pruebas/admin_productos_rls_prueba.sql` (8/8 OK en desarrollo).
- Los reembolsos se hacen en Mercado Pago (`POST /v1/orders/{id}/refund`), no en la tienda.

### Confirmar con Javi
- Precio e idioma de los productos reales (`reales.ts`, marcados con `// PRECIO PROVISIONAL` y `// IDIOMA POR CONFIRMAR`). En desarrollo ya están cargados con esos valores provisionales; corregirlos ahí y confirmarlos antes de cargarlos en producción.
- Tarifa de envío (`src/lib/envio.ts`, `// TARIFA PROVISIONAL, CONFIRMAR CON JAVI`).
- Máximo de piezas por producto por compra: 10 (`src/lib/carrito/reglas.ts`, `// LÍMITE PROVISIONAL, CONFIRMAR CON JAVI`). También está en `crear_pedido` (`c_max_por_producto`): si cambia, cambiar los dos.
- Vigencia del pedido sin pagar: 30 minutos (`src/lib/pedidos/reglas.ts`, `// VIGENCIA PROVISIONAL`).
- Excluir pagos en efectivo y en cajero (OXXO, etc.) (`EXCLUIR_PAGOS_DIFERIDOS` en `src/lib/pedidos/reglas.ts`): se aprueban después de que el pedido vence.

### Técnicos
- Datos de ejemplo (`src/lib/catalogo/ejemplo.ts`): solo en el proyecto de desarrollo, marcados con [EJEMPLO], y se borran antes de producción (`delete from public.productos where descripcion like '[EJEMPLO]%';`). Nunca correr el INSERT de ejemplos en producción. Hay un candado que da error si la fuente es `local` en la producción de Vercel (solo con `VERCEL_ENV=production`). Con pedidos de prueba que los usen, el delete fallará por `on delete restrict`: habrá que ocultarlos o borrar antes esos pedidos de prueba.
- Liberación perezosa de pedidos vencidos: ocurre al crear pedidos, en el webhook y en la página de resultado. Si nadie compra, el catálogo puede mostrar "Agotado" un rato de más. La 0006 agrega `pg_cron` cada 5 minutos (corrida en desarrollo).
- Deadlock entre `liberar_pedidos_vencidos` y `crear_pedido`: resuelto por la 0006 (corrida en desarrollo). Cualquier función nueva que toque stock (panel admin) debe bloquear productos en orden por id, en una sola pasada.
- La cotización del carrito no es un compromiso: el pedido recalcula y guarda el precio y el envío de ese momento (ya implementado en `crear_pedido`).
- Paginación real: HECHA (48 por página, `?pagina=N`).
- Fotos: HECHO (Storage, `remotePatterns`, detección por bytes).
- 404 real de productos: HECHO en `src/proxy.ts` (consulta con la llave pública y responde 404 con la página `/catalogo/no-disponible`; `NextResponse.rewrite` no respeta el código, por eso se hace con fetch). Si la fuente del catálogo cambiara a `local`, el proxy seguiría consultando Supabase.

## Reglas
- Trabaja en pasos pequeños. Antes de cambios grandes, propón un plan y espera mi aprobación.
- Nunca guardes datos de tarjeta. El pago va por el checkout de Mercado Pago.
- El precio siempre se calcula en el servidor, nunca se confía en el del navegador.
- Verifica la firma de los webhooks de pago.
- Secretos solo en .env.local, nunca en el código ni en git.
- Activa RLS en todas las tablas de Supabase. El panel admin solo para usuarios admin.
- Explica en español sencillo qué hiciste y cómo probarlo.
- Haz commit al terminar cada paso que funcione.

## Diseño
Referencia visual: design/index.html (fondo negro, texto #f5f5f7, acento #2997ff, fuente del sistema).
