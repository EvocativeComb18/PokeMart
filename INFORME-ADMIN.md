# Informe: bloque 2026-12-17 (migraciones 0009-0012, marca y negocio, celular, panel, producción)

Rama `paso7-admin`, con push hecho (rama y tag `paso7-ok`). Fecha: 2026-12-17.
- Sin producción ni compras.
- No leí `.env.local` ni ninguna clave.
- Sin merge a main.

Informes anteriores en git: `git show 9702098:INFORME-ADMIN.md` y anteriores.

## Resumen en 30 segundos

- **0009 y 0010 aplicadas en desarrollo** con SQL idéntico al archivo:
  - el md5 de lo que guarda Supabase es igual al del archivo;
  - pasan **todas** las pruebas SQL: 0003 28/28, 0005 17/17, 0006 9/9,
    0007 6/6, 0008 26/26, 0009 15/15 y 0010 9/9;
  - ninguna dijo FALLA.
- **0011 y 0012 escritas, SIN aplicar.** Sus pruebas tampoco se han corrido:
  no toqué desarrollo con ellas.
- Las **312 pruebas locales** pasan, igual que lint, typecheck y build.
  **Tag `paso7-ok` creado.**
- Un **revisor independiente** revisó todo el diff: sin hallazgos altos. Corregí
  lo que aplicaba; abajo está lo que queda.
- **Tu `npm run dev` necesita reiniciarse**: responde 404 en /privacidad
  porque moví la página.

## Archivos para adjuntar

| Archivo | Qué es |
|---|---|
| `INFORME-ADMIN.md` | Este informe |
| `supabase/migrations/0011_anonimizar_pedidos.sql` + `supabase/pruebas/0011_prueba.sql` | Anonimizar (sin aplicar; 15 pruebas) |
| `supabase/migrations/0012_permisos_y_politicas.sql` + `supabase/pruebas/0012_prueba.sql` | rls_auto_enable y políticas (sin aplicar; 8 pruebas) |
| `pruebas/comparar-esquema.sql` | Comparar el esquema de dos proyectos (solo lee) |
| `docs/plan-envia.md` | Evaluación de Envía.com (sin código) |
| `docs/renombrar-tienda.md` | Pasos para cambiar de nombre |
| `docs/probar-en-celular.md` | Abrir la tienda en el celular (red de confianza) |
| `docs/importar-productos.md` | Propuesta de importar CSV (sin implementar) |
| `PRODUCCION.md` | Ahora con respaldos (8), monitoreo (9) y pagos acreditados tarde (6.1) |
| `src/config/marca.ts`, `src/config/negocio.ts` | Marca y datos del negocio en un solo lugar |

## Commits

| Commit | Qué | Verificación |
|---|---|---|
| `6149d68` | 0009 y 0010 aplicadas; aviso del límite por IP; firma solo en minúsculas; fotos por Route Handler; `comparar-esquema.sql` | lint, typecheck, pruebas, build |
| `13abd28` | 0011 y 0012 (sin aplicar) y `plan-envia.md` | lint y typecheck (solo SQL, documentos y una etiqueta; build no) |
| `1729e6a` | Marca y datos del negocio; páginas de envíos y preguntas; prelanzamiento; privacidad | lint, `tsc`, pruebas, build y `next start` |
| `911a2aa` | Celular (16 px, 44 px, desbordes) y `allowedDevOrigins` | lint, `tsc`, pruebas (build en el último commit) |
| `b38b5ce` | Panel: búsqueda, filtro y Duplicar; propuesta de importar CSV | lint, `tsc`, pruebas (build en el último commit) |
| `74576d4` | `PRODUCCION.md` | solo documentación |
| `c8126a1` | Correcciones de la revisión independiente y CLAUDE.md | lint, typecheck, pruebas y **build** |
| (este) | INFORME-ADMIN.md | — |

## Cambios: tu corrección y los puntos 1 a 15

**Corrección al 4: `confirmar_pago` NO reembolsa.** Leí la versión vigente
(de la 0008) y lo dejé escrito así en CLAUDE.md y en PRODUCCION.md (6.1).

Si llega un cobro aprobado, en MXN y por el monto exacto, para un pedido ya
`cancelado`, llama a `pedido_reapartar_stock`. Esa función intenta descontar
**todas** las piezas: todo o nada, y no revisa si el producto sigue
publicado.
- **Si alcanzan:** el pedido queda `pagado` (`pagado_tras_vencer`) y sale el
  correo de pago.
- **Si falta alguna:**
  - no se descuenta nada y el pedido sigue `cancelado`;
  - queda `requiere_revision` con `pagado_sin_stock: pago <id>` y
    `mp_estado = 'approved'`;
  - no sale correo.
- **El reembolso lo hace Javi a mano** en Mercado Pago y después resuelve la
  revisión con una nota.

Además cambié el correo "pago en proceso". Decía "te reembolsaremos"; ahora
dice "revisaremos tu caso y te devolveremos el pago por Mercado Pago".

**1. 0009 y 0010.**
- **Antes de aplicar** comprobé que no existía ninguna columna, función ni
  tabla de ellas. Las apliqué con el conector, en orden y con el contenido
  exacto de cada archivo.
- **md5 de lo guardado en `supabase_migrations`:**
  - 0009 `3127ff2e0ff45f11c9af1eec399e35aa`;
  - 0010 `5eb7e8379511f82f37b20f8e1786af05`.

  Los dos son iguales al md5 del archivo.
- **`has_function_privilege`:**

| Función | public | anon | authenticated | service_role | security definer / search_path |
|---|---|---|---|---|---|
| `admin_cancelar_pedido_pagado(uuid,text)` | no | no | **sí** | no | sí / vacío |
| `admin_contadores()` | no | no | **sí** | no | sí / vacío |
| `reclamar_correo_proceso(uuid)` | no | no | no | **sí** | sí / vacío |
| `marcar_correo_proceso_enviado(uuid)` | no | no | no | **sí** | sí / vacío |
| `liberar_correo_proceso(uuid)` | no | no | no | **sí** | sí / vacío |
| `rate_limit_check(text,text,integer,integer)` | no | no | no | **sí** | sí / vacío |
| `productos_actualizar_updated_at()` | sí | sí | sí | sí | **no** (invoker) / vacío |

- **`productos_actualizar_updated_at`:** cualquiera la puede ejecutar, pero
  es una función de disparador, y Postgres no deja llamarla fuera de un
  disparador. No hay riesgo y no la cambié.
- **`rls_auto_enable`:** salió en la misma revisión. Es security definer y
  anon la puede ejecutar por `/rest/v1/rpc`; el asesor de Supabase lo marca
  como aviso. Lo quita la 0012.

**2. `[limite_ip/abierto]`.**
- Ahora es `console.warn`, que no sale como alerta roja de Next, y se
  registra **una vez por cubeta**: `[limite_ip/abierto] codigo=… cubeta=…`.
- Con la 0010 aplicada no debería salir. Si sale, falta `LIMITE_IP_SECRETO`
  o algo falla.

**3. Firma del webhook.**
- `firma.ts` acepta **solo** `data.id` en minúsculas.
- El registro dice `[webhook] firma=ok`.
- Pruebas: 8, incluida "firmado tal cual (con mayúsculas) → inválida".
- Anotado en CLAUDE.md y en la guía de la prueba pública.

**4. `liberar_pedidos_vencidos`.** Sin cambios. La decisión quedó anotada
(ver la corrección de arriba).

**5. Fotos (hallazgo B4).**
- **Cómo se sube:** con el Route Handler `POST /admin/fotos/subir`, solo para
  admin. Antes de leer el cuerpo revisa:
  1. que el **Origin** sea el del sitio;
  2. que quien la manda sea **admin**;
  3. el **Content-Length**: obligatorio y de máximo 4 MB + 64 KB.

  Después aplica las mismas reglas de siempre: formato por los bytes,
  nombre uuid y `updated_at`.
- **Límite de las Server Actions:** el `bodySizeLimit` bajó de **4.5 MB a
  128 KB**. "Quitar foto" sigue siendo una Server Action, porque es pequeña.
- **Lo que no se puede subir:** sin sesión, el proxy manda a `/login`; desde
  otro sitio responde 403.

**6. 0011 (sin aplicar).** Hace cuatro cosas:
- **`anonimizar_pedido(pedido)`, solo admin:**
  - solo pedidos `enviado` o `cancelado` sin revisión abierta;
  - responde `muy_reciente` si el pedido se envió hace menos de 1 día, o si
    se canceló hace menos de 30 días y tuvo orden de Mercado Pago;
  - reemplaza nombre, correo (`anonimizado@pedido.invalid`), teléfono,
    dirección, guía y los textos libres de Javi;
  - conserva montos, productos, paquetería y estado de la República;
  - deja el evento `datos_anonimizados`.
- **`depurar_pedidos_antiguos()`:** corre cada día con pg_cron (09:23 UTC).
- **Tabla `ajustes_privacidad`:** el plazo está en **`plazo_conservacion_dias`
  = NULL: PENDIENTE del abogado**. Mientras sea NULL, la depuración no hace
  nada.
- **El mismo plazo** se pone en `src/config/negocio.ts`.

No hice el botón del panel, porque la función no existe hasta aplicar la
0011.

**7. `docs/plan-envia.md`.** Cubre:
- **la API:** rate, generate, cancel, generaltrack, pickup, código postal y
  webhooks firmados con HMAC;
- **los costos:** saldo prepago, sobrepeso y zona extendida;
- **los riesgos:** guía doble si se corta la red, errores con HTTP 200 y
  privacidad;
- **tres opciones,** y recomiendo empezar por la **A**: solo en el panel, sin
  tocar el checkout;
- **las preguntas para Envía.**

Lo no documentado está marcado como tal.

**8. Marca en un solo lugar (`src/config/marca.ts`).**
- **Quién la lee:** la barra, el pie, los títulos de todas las páginas, Open
  Graph, los 3 correos, la descripción de la orden de Mercado Pago, los
  legales, el emblema (`conNombre` da el nombre accesible) y robots y
  sitemap (`dominio` como respaldo de `NEXT_PUBLIC_SITE_URL`).
- **Lo que no depende del nombre:**
  - la clave del carrito ahora es neutral (`tienda.carrito.v1`) y migra sola
    desde `pokemart.carrito.v1` y `holo.carrito.v1`;
  - la cookie ahora es `pedido_pendiente`; lee también la anterior y la
    borra al guardar.
- **Prueba:** `pruebas/marca/prueba-marca.ts` (20) cambia el nombre en vivo y
  revisa correos, Mercado Pago, títulos, pie y emblema. Además falla si el
  nombre aparece escrito a mano en otro archivo de `src/`; me atrapó un
  comentario.
- **Pasos para renombrar:** `docs/renombrar-tienda.md`.

**9. Datos del negocio (`src/config/negocio.ts`).**
- Los 15 datos que pediste, cada uno como `pendiente("…")`.
- **Quién los lee:**
  - /terminos y /privacidad;
  - el pie;
  - los correos (solo los datos ya llenos, por ejemplo "¿Dudas? Escríbenos
    a…");
  - las páginas **/envios-y-devoluciones** y **/preguntas-frecuentes**,
    enlazadas desde el pie y desde el checkout.
- Las cuatro páginas ahora tienen barra y pie (grupo de rutas `(info)`; las
  URL no cambian).
- **`pruebas/prelanzamiento.ts`** corre antes de cada `npm run build` y lista
  **27 pendientes**: los de `negocio.ts`, el dominio, cada `[PENDIENTE]`
  legal escrito en las páginas y los borradores. **En la producción de
  Vercel el build falla**; en tu Mac y en las vistas previas solo avisa.
  `npm run prelanzamiento` sirve para revisarlo a mano.

**10. Celular** (auditoría de código; no hay navegador en esta Mac).

| Revisé | Resultado |
|---|---|
| Meta viewport | `width=device-width, initial-scale=1`; no se bloquea el zoom. Lo dejé explícito y agregué `theme-color`. |
| Letra de los campos (16 px o más) | **Falla corregida:** los campos de los filtros del catálogo tenían 15 px (zoom en iPhone) y ahora tienen 16. Checkout, login y panel ya tenían 16–17. |
| Áreas táctiles de 44 px | **Corregidas:** enlaces de la barra, contador del carrito, botones − y + (eran de 36 px), "Quitar", paginación, filtros, enlaces del pie, casilla de términos (ahora toda la etiqueta), menú del panel y "Quitar" foto. |
| `autocomplete` / `inputMode` / `type` en el checkout | Ya estaban bien: name, email, tel-national, address-line1/2, postal-code, address-level1/2. Agregué al correo `inputMode="email"`, sin mayúscula ni corrector; al nombre, mayúscula por palabra; al código postal, `pattern="[0-9]{5}"` sin corrector. |
| Desborde horizontal | Las tablas del panel ya se desplazan dentro de su recuadro. Agregué `overflow-wrap: break-word` global (correos y guías largas). En pantallas de menos de 380 px se esconde "Por qué PokeMart" de la barra. El correo del admin se recorta. |
| Breakpoints | `sm`/`md` bien usados: el checkout y el carrito pasan a una columna. |

También agregué `allowedDevOrigins` **solo en `next dev`**, con las IPv4
privadas exactas de tu Mac (no rangos enteros), y la guía
`docs/probar-en-celular.md`, con sus advertencias de seguridad.

**11. Panel.**
- **Búsqueda por nombre:** sin acentos y con los comodines escapados.
- **Filtro:** Todos, Borradores, Publicados y **Pocas piezas** (3 o menos,
  marcadas en amarillo).
- **"Duplicar producto"** en la página de edición:
  - crea un borrador, con slug `-copia`, o `-copia-2`, `-copia-3`… si ya
    existe;
  - **no copia las fotos**: si dos productos compartieran el mismo archivo,
    quitar la foto de uno la borraría del otro;
  - revisa `verificarAdmin` primero y RLS al insertar.
- **Pruebas:** 24.
- **Propuesta de CSV:** `docs/importar-productos.md`.

**12. PRODUCCION.md.**
- **Sección 8:** respaldos por plan.
  - **Free:** ninguno descargable.
  - **Pro:** 7 días.
  - **Team:** 14 días.
  - **Enterprise:** hasta 30 días.
  - **PITR:** complemento de pago.
  - **Fotos:** no van en el respaldo de la base.
  - **Exportación manual** con la Supabase CLI. No está instalada: hay que
    instalarla aparte y lo vemos juntos.
  - Dónde guardar el respaldo: tiene datos personales.
  - Una prueba de restauración en un proyecto temporal.
- **Sección 9:** qué vigilar.
  - cada día: panel, webhooks de Mercado Pago y Resend;
  - una tabla de búsquedas en los registros de Vercel;
  - consultas SQL de solo lectura cada semana: fallos de pg_cron, pagados
    sin enviar, correos que no salieron y pedidos en revisión.

**13. Cookies.**
- **Confirmado en el código:** solo hay cookies técnicas: el carrito en
  `localStorage`, `pedido_pendiente` y la sesión `sb-` del panel. No hay
  analítica, píxeles, scripts ni fuentes de terceros. El Aviso de
  privacidad ya lo dice y explica por qué no se pide aceptar cookies.
- **Lo que podría contradecirlo:** el **seguimiento de clics y aperturas de
  Resend** en los correos. No es una cookie del sitio, pero sí rastreo.
  Quedó como `[PENDIENTE]` en /privacidad: hay que apagarlo antes de lanzar.
- **Lo que corregí:** el aviso decía que Resend solo mandaba el correo de
  pago; ahora menciona los tres.
- **¿Hace falta un aviso de cookies?** Por lo que revisé, no: no hay cookies
  más allá de las técnicas. Que lo confirme el abogado.

**14. Migraciones desde cero.**
- **Lo que no pude hacer:**
  - Docker Desktop está instalado, pero **no está corriendo**, y no hay
    Supabase CLI ni Postgres local;
  - correr la Supabase CLI local requiere Docker y **descargar la CLI y sus
    imágenes**. No instalé nada.
- **Lo que hice:**
  - `pruebas/comparar-esquema.sql`, que solo lee y compara tablas, columnas,
    restricciones, índices, RLS, políticas, permisos de tablas, secuencias y
    funciones por rol, md5 del código de cada función, disparadores,
    extensiones, disparadores de eventos, el bucket y pg_cron;
  - lo corrí en desarrollo, solo en lectura: **TOTAL
    `48060d11bccf7bb91878bf9fe53cdb65`**, 269 líneas antes de agregarle las
    secuencias. Tu corrida dará otro TOTAL porque ahora incluye las
    secuencias.
  - Comparé el md5 del código de las **26 funciones** de desarrollo con su
    última definición en las migraciones: **todas idénticas**.
- **Dependencias de cosas hechas fuera de las migraciones:**
  1. `rls_auto_enable` y el disparador de eventos `ensure_rls` los **crea
     Supabase**, según una opción al crear el proyecto. No están en ninguna
     migración.
  2. Los **permisos por omisión del proyecto.** En desarrollo, las tablas y
     funciones nuevas no quedan expuestas a la API, y las secuencias son
     solo del dueño. Las migraciones quitan permisos de tablas y funciones
     de forma explícita, pero **no** de secuencias ni de funciones de
     disparador. Un proyecto con otra opción daría diferencias ahí.
  3. 0001 a 0004 se corrieron a mano y **no aparecen** en
     `supabase_migrations` (0005 a 0010 sí).
  4. 0001 usa `auth.users`, así que solo funciona en Supabase, no en un
     Postgres solo.
- Lo anoté en PRODUCCION.md: crear producción con las mismas opciones y
  comparar con el script.

**15. 0012 (sin aplicar).**
- Quita a public, anon y authenticated el permiso de ejecutar
  `rls_auto_enable`, si existe. El disparador de eventos sigue funcionando.
- **Políticas de lectura de productos:** quedaron **una por rol**, no una
  sola para los dos roles:
  - anon: `activa`;
  - authenticated: `activa or (select is_admin())`.
- **Por qué no una sola:** anon no tiene permiso de ejecutar `is_admin()`, y
  Postgres revisa ese permiso al preparar la consulta. Una política
  compartida rompería el catálogo público, o habría que darle a anon permiso
  sobre `is_admin()`, que es peor.
- **Qué resuelve:** el aviso "Multiple Permissive Policies" del asesor de
  Supabase, que solo marcaba al rol authenticated.
- **Pruebas:** 8, entre ellas que anon no ve inactivos ni buscándolos por id,
  que un usuario sin rol admin solo ve activos y que el admin ve borradores.

## Revisión independiente (después de terminar)

Sin hallazgos altos.

**Corregido:**
- guardia de tiempo en `anonimizar_pedido`, con una prueba nueva, la 6b;
- el seguimiento de Resend, marcado en /privacidad;
- el texto de anonimización: ahora dice "enviado o cancelado" y que los
  pedidos en revisión se conservan;
- preguntas frecuentes y envíos ya no prometen correos si el correo no está
  configurado;
- el sitemap ya no lista páginas con noindex;
- la subida de fotos detrás de un túnel o desde el celular: solo en
  `next dev` acepta el host con http y https.

**Queda sin corregir** (anotado en CLAUDE.md):
- **`jiti`:** lo usa `prebuild`, pero llega solo como dependencia indirecta.
  Declararlo cambia el lockfile; dime si lo hago.
- **El candado de prelanzamiento se salta** si alguien cambia el Build
  Command de Vercel a `next build`.
- **Pago muy tardío:** un pago que llegue más de 30 días después de cancelar
  un pedido ya anonimizado lo marcaría pagado sin dirección. Es muy
  improbable; se arreglaría con otra migración.
- **El aviso `limite_ip/abierto`** sale una vez por cubeta: un segundo
  motivo distinto no se registra. Solo pasa en desarrollo.

## Resultados de las pruebas SQL, línea por línea (desarrollo, 2026-12-17, después de aplicar 0009 y 0010)

```
### 0009 (15/15)
OK    1. sin sesión y service_role: sin permiso de ejecutar y nada cambia (12/12)
OK    2. usuario sin rol admin: no_autorizado y nada cambia
OK    3. motivo de menos de 3 caracteres: datos_invalidos
OK    4. pedido sin pagar: no_pagado (no_pagado)
OK    5. pedido enviado: ya_enviado (ya_enviado)
OK    6. pedido inexistente: no_existe
OK    7. pagado: cancelado, motivo guardado y stock exacto (+2 Pikachu, +3 Lugia)
OK    8. cancelar otra vez: ya_cancelado y el stock no sube de nuevo
OK    9. evento pedido_cancelado con detalle fijo y sin datos personales (1)
OK    10. pedido cancelado: no se reclama el correo de pago
OK    11. bloqueo: pedido primero, productos en orden por id; security definer
OK    12. contador por_enviar exige mp_estado approved (2)
OK    13. correo en proceso: solo con processing guardado, una sola vez
OK    14. pago aprobado: no se reclama el correo en proceso
OK    15. correo en proceso: solo service_role (3/3)
### 0010 (9/9)
OK    1. 3 permitidas, la 4a rechazada con segundos para reintentar (373 s)
OK    2. otra clave (otra IP) sigue permitida
OK    3. otra cubeta de la misma IP sigue permitida
OK    4. en la ventana siguiente vuelve a permitir
OK    5. clave que no es HMAC, cubeta rara o ventana enorme: datos_invalidos (3/3)
OK    6. permisos: solo service_role ejecuta; nadie lee la tabla (4/4)
OK    7. la tabla rechaza una IP en claro (solo HMAC de 64 hex)
OK    8. pg_cron: limpieza cada hora de filas de más de 1 día
OK    9. service_role sin permisos sobre public.admins
### 0003 (28/28)
OK    1. crear_pedido descuenta stock y calcula el total con el precio de la base
OK    2. sin stock: error sin_stock y no cambia nada (todo o nada)
OK    3a. un precio inventado en la entrada se ignora
OK    3b. cantidad 11, cantidad 1.5, id falso, repetido, sin términos y CP inválido se rechazan (6/6)
OK    3c. cancelar_pedido_pendiente devuelve el stock
OK    4. monto distinto: no marca pagado (monto_distinto)
OK    5. otra moneda: no marca pagado (monto_distinto)
OK    6. pago rechazado: no marca pagado (no_aprobado)
OK    7. pago aprobado, MXN y monto exacto: pagado (pagado)
OK    8. aviso repetido: idempotente (ya_pagado)
OK    9. segundo pago del mismo pedido: a revisión (pago_duplicado)
OK    10. tercer pedido sin pagar con el mismo correo o teléfono: limite_pendientes
OK    11. liberar_pedidos_vencidos cancela y devuelve stock (1 liberado/s)
OK    12. pago después de vencer: reaparta stock y marca pagado (pagado_tras_vencer)
OK    14a. [0004] orden con id alfanumérico: registrada y pagada (pagado)
OK    14b. [0004] registrar_orden: una sola vez y solo ids válidos
OK    14c. [0004] orden distinta a la registrada: no confirma nada (orden_distinta)
OK    14d. [0004] reembolso: a revisión sin cambiar el estado (pago_revertido)
OK    14e. [0004] reembolso repetido: idempotente (pago_revertido)
OK    14f. [0004] reembolso parcial y contracargo: a revisión con el estado nuevo
OK    14g. [0004] aprobado sin moneda: no marca pagado, a revisión (monto_distinto)
OK    14h. [0004] reembolso de un cobro que no confirmó el pedido: no lo marca revertido (no_aprobado)
OK    13a. anon no puede ejecutar crear_pedido
OK    13b. anon no puede leer pedidos
OK    13c. usuario sin ser admin ve 0 pedidos
OK    13d. service_role no puede insertar directo en pedidos
OK    13e. service_role no puede cambiar el stock directo
OK    13f. service_role puede ejecutar funciones y leer pedidos
### 0005 (17/17)
OK    1. enlaces https de Mercado Pago aceptados (5/5)
OK    2. enlaces falsos rechazados, incluidos mercadopago.com@evil.com, evilmercadopago.com, http://, .com.ru y .com.xx (16/16 + null)
OK    3. registrar_orden rechaza los 5 enlaces falsos y no guarda nada (5/5)
OK    4. registrar_orden guarda la orden y el enlace de pago
OK    5. registrar_orden no se puede repetir
OK    6. el CHECK de la tabla rechaza un enlace falso escrito directo
OK    7. solo existe registrar_orden(pedido, orden, enlace)
OK    8. cancelado y pagado después, con stock: pagado y piezas apartadas de nuevo (pagado_tras_vencer)
OK    9. cancelado y pagado después, sin stock: a revisión, sin marcar pagado (pagado_sin_stock)
OK    10. registrar_orden no toca un pedido cancelado
OK    11. correo de un pedido sin pagar: no se reclama
OK    12. pedido pagado: el correo se reclama una sola vez
OK    13. si el envío falla, se libera y se puede reintentar
OK    14. correo enviado: marcado y nunca se vuelve a enviar
OK    15. un reclamo colgado más de 10 minutos se puede retomar
OK    16. el CHECK impide marcar enviado el correo de un pedido sin pagar
OK    17. permisos: anon/authenticated sin acceso; service_role solo por funciones (6/6)
### 0006 (9/9)
OK    1. libera los 2 pedidos vencidos pendientes (2)
OK    2. A y B quedan cancelados
OK    3. stock devuelto y sumado por producto (Pikachu y Lugia)
OK    4. no toca pedidos pagados ni sin vencer
OK    5. sin vencidos: 0 y nada cambia (0)
OK    6. productos bloqueados juntos en orden por id; security definer y search_path vacío
OK    7. pg_cron: una tarea activa cada 5 minutos
OK    8. permisos: anon/authenticated no; service_role sí (3/3)
OK    9. liberado por vencimiento = cancelado a mano (estado, cancelado_en, stock)
### 0007 (6/6)
OK    1. pedido pagado sin revisión: se reclama una sola vez
OK    2. pedido enviado: no se puede reclamar el correo
OK    3. pedido pagado en revisión: no se puede reclamar el correo
OK    4. pedido sin pagar: no se puede reclamar el correo
OK    5. reclamo colgado se retoma; ya enviado no se vuelve a reclamar
OK    6. permisos: anon/authenticated no; service_role sí (3/3)
### 0008 (26/26)
OK    1. anon (sin sesión) y service_role no ejecutan funciones del panel (4/4)
OK    2. usuario sin rol admin: no_autorizado en las 4 funciones y nada cambia (4/4)
OK    3. usuario sin rol admin no ve eventos
OK    20. Storage: sin rol admin y sin sesión no suben ni listan (4/4)
OK    4. guía o paquetería inválidas: datos_invalidos y nada cambia (3/3)
OK    5. pedido sin pagar: no_pagado (no_pagado)
OK    6. pedido en revisión: en_revision (en_revision)
OK    7. pedido inexistente: no_existe
OK    8. pagado: enviado con paquetería, guía y fecha (enviado)
OK    9. repetir: ya_enviado y la guía no cambia
OK    10. resolver revisión: exige nota; guarda quién, cuándo y nota (resuelto)
OK    11. resolver otra vez: sin_revision
OK    12. eventos registrados y visibles para el admin (2/2)
OK    13. admin no escribe directo en pedidos ni en eventos (2/2)
OK    14. admin_contadores para el admin
OK    15. correo de envío: solo enviados, una vez, solo service_role (5/5)
OK    16. Storage: bucket productos (5 MB, sin SVG) y 4 políticas solo admin
OK    17. reembolsado y resuelto: no se envía (pago_no_aprobado)
OK    18. reembolso repetido no reabre la revisión; un contracargo nuevo sí
OK    19. correo de pago: no se reclama con pago revertido aunque esté resuelto
OK    21. Storage: el admin sube y lista (2/2)
OK    22. corregir guía: datos_invalidos y no_enviado (no_enviado)
OK    23. corregir guía de un enviado: corregida y con evento (corregida)
OK    24. corregir con los mismos datos: sin_cambios y sin evento
OK    25. corregir guía: no_existe
OK    26. eventos sin datos personales
```

0011 (15) y 0012 (8): **sin correr**, porque sus migraciones no están
aplicadas.

## Resultados de las pruebas locales, línea por línea (312/312 OK)

```
### pruebas/admin/prueba-etapa-b.ts
OK    firmas JPG, PNG y WebP reconocidas
OK    AVIF reconocido (marca principal o compatible)
OK    SVG, HTML y vacío rechazados
OK    sin admin: No autorizado y no lee ni sube nada
[admin/fotos/rechazada] motivo=formato formato=svg_o_texto primeros_bytes=texto_omitido bytes_total=71 producto=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
OK    SVG declarado: rechazado
[admin/fotos/rechazada] motivo=formato formato=svg_o_texto primeros_bytes=texto_omitido bytes_total=71 producto=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
OK    SVG disfrazado de PNG: rechazado por los bytes y el mensaje dice los formatos aceptados
[admin/fotos/rechazada] motivo=formato formato=svg_o_texto primeros_bytes=texto_omitido bytes_total=38 producto=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
OK    HTML con extensión .jpg: rechazado
OK    WebP real con extensión .jpg: aceptado como uuid.webp con content-type image/webp
OK    WebP real con extensión .png: aceptado como uuid.webp con content-type image/webp
OK    PNG con extensión .jpg: aceptado como uuid.png
OK    WebP sin tipo declarado por el navegador: aceptado
OK    JPG en CMYK: aceptado como JPG
OK    HEIC (iPhone): rechazado con mensaje que explica cómo exportar a JPG
OK    registro del rechazo: formato, primeros bytes y tamaño, SIN nombre de archivo
OK    archivo de texto (por ejemplo un CSV) rechazado: el registro NO guarda sus primeros bytes
[admin/fotos/rechazada] motivo=grande bytes_total=4194305 producto=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb
OK    más de 4 MB (límite de Vercel): rechazado
OK    JPG válido: se sube como <uuid>.jpg (nunca el nombre del usuario)
OK    ya tiene 8 fotos: rechazado
OK    producto cambiado desde que se abrió la página: no sube
OK    si no se pudo guardar en el producto, se borra el archivo subido
OK    la base no deja guardar (RLS): No autorizado y se borra el archivo
OK    se perdió la respuesta pero la base SÍ guardó: el archivo NO se borra
OK    id inválido: no hace nada
OK    quitar sin admin: No autorizado y no toca nada
OK    quitar foto de Storage: la saca del producto y borra el archivo
OK    quitar foto local: no intenta borrar nada del bucket
OK    quitar una foto que no es del producto: no borra nada (no se borran archivos ajenos)
OK    foto de Storage con uuid y foto local: válidas
OK    URL rechazada: <supabase>/storage/v1/object/public/productos/foto.jpg
OK    URL rechazada: <supabase>/storage/v1/object/public/productos/cccccccc-cccc-4ccc-8ccc-cccccccccccc.svg
OK    URL rechazada: https://evil.supabase.co/storage/v1/object/public/productos/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg
OK    URL rechazada: <supabase>/storage/v1/object/public/productos/../cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg
OK    URL rechazada: <supabase>/storage/v1/object/public/productos/cccccccc-cccc-4ccc-8ccc-cccccccccccc.jpg?x=1
OK    URL rechazada: https://evil.com/x.jpg
OK    marcar enviado sin admin: No autorizado y no llama a la base
OK    corregir guía sin admin: No autorizado y no llama a la base
OK    resolver revisión sin admin: No autorizado y no llama a la base
OK    marcar enviado sin confirmar la casilla: no llama a la base
OK    paquetería/guía inválidas ("<script>", "ABC123"): no llama a la base
OK    paquetería/guía inválidas ("DHL", "<b>x</b>"): no llama a la base
OK    paquetería/guía inválidas ("DHL", "x"): no llama a la base
OK    paquetería/guía inválidas ("", "ABC123"): no llama a la base
OK    paquetería/guía inválidas ("DHL\nBcc: x@y.z", "ABC123"): no llama a la base
OK    enviado: llama a admin_marcar_enviado y programa el correo de envío
OK    ya_enviado: mensaje de error y SIN correo
OK    no_pagado: mensaje de error y SIN correo
OK    en_revision: mensaje de error y SIN correo
OK    pago_no_aprobado: mensaje de error y SIN correo
OK    no_existe: mensaje de error y SIN correo
OK    error: mensaje de error y SIN correo
OK    corregir guía: sin correo nuevo
OK    resolver revisión: programa el correo de envío (la base decide si aplica)
OK    reenviar correo sin admin: No autorizado y no programa nada
OK    reenviar correo con id inválido: no programa nada
OK    resolver con nota de 2 caracteres: no llama a la base
OK    cancelar pagado sin admin: No autorizado y no llama a la base
OK    cancelar pagado sin la casilla del reembolso: no llama a la base
OK    cancelar pagado con motivo de 2 caracteres: no llama a la base
OK    cancelar pagado: llama a admin_cancelar_pedido_pagado y no manda correos
OK    cancelar pagado con respuesta ya_cancelado: mensaje de error
OK    cancelar pagado con respuesta ya_enviado: mensaje de error
OK    cancelar pagado con respuesta no_pagado: mensaje de error
OK    cancelar pagado con respuesta no_existe: mensaje de error
OK    cancelar pagado con respuesta error: mensaje de error
OK    correo de envío: paquetería y guía escapadas
OK    correo de envío: sin correo, teléfono ni dirección
OK    correo de envío: sin enlace a la página de pago
OK    correo de envío fallido: se libera (se puede reintentar), no se marca
[correo/envio] pedido=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb resultado=enviado
OK    correo de envío: una sola vez (reclamo) con llave pedido-envio-<id>
### pruebas/admin/prueba-guard-admin.ts
OK    sin sesión: sin_sesion (ni pregunta is_admin)
OK    token rechazado por Supabase Auth: sin_sesion
OK    Supabase Auth no responde: sin_sesion
OK    con sesión sin rol admin: no_admin
OK    is_admin devuelve "true": no_admin
OK    is_admin devuelve 1: no_admin
OK    is_admin devuelve null: no_admin
OK    is_admin devuelve undefined: no_admin
OK    is_admin devuelve {"ok":true}: no_admin
OK    is_admin con error: no_admin
OK    is_admin no responde: no_admin
OK    admin: admin
OK    crear sin sesión o sin rol (null): No autorizado y 0 escrituras
OK    editar sin sesión o sin rol (null): No autorizado y 0 escrituras
OK    verificarAdmin lanza error: No autorizado y 0 escrituras
OK    sin admin: no devuelve errores de campos ni valores
OK    admin con precio inválido: no escribe
OK    admin con datos válidos: crea una vez
OK    id que no es uuid: no escribe
OK    actualizado_en con texto raro: no escribe
OK    producto cambiado mientras se editaba: aviso de recargar
OK    slug repetido: error en el campo slug
OK    la base (RLS) rechaza: No autorizado
OK    sellado válido: precio en centavos, slug del nombre, estado Sellado, sin rareza, borrador
OK    carta suelta sin rareza ni estado: errores
OK    carta suelta completa: válida
OK    sellado ignora rareza y estado enviados
OK    tipo desconocido: error
OK    idioma desconocido: error
OK    precio "0": error
OK    precio "-5": error
OK    precio "1e5": error
OK    precio "12.345": error
OK    precio "": error
OK    precio "99999999999": error
OK    piezas "-1": error
OK    piezas "1.5": error
OK    piezas "abc": error
OK    piezas "": error
OK    piezas "1000001": error
OK    slug "Con Mayus": error
OK    slug "con espacio": error
OK    slug "a--b": error
OK    slug "-a": error
OK    slug "ñandú": error
OK    slug "a/b": error
OK    el formulario principal ignora un campo fotos (se manejan aparte)
OK    nombre de 121 caracteres: error
OK    descripción con HTML se guarda como texto (React la escapa al mostrarla)
OK    caracteres de control se quitan
OK    publicado marcado: activa = true
OK    slug desde nombre sin acentos ni símbolos
OK    precio "12,50" (coma decimal): error, no 1250 pesos
OK    precio "$12,345.50": 1234550 centavos
OK    nombre sin letras y slug vacío: pide escribir el slug
### pruebas/admin/prueba-panel-productos.ts
OK    sin parámetros: todos y sin búsqueda
OK    filtros Borrador, Publicado y Pocas piezas
OK    estado raro en la URL: se ignora (todos); repetido: el primero
OK    búsqueda: sin caracteres de control ni *, espacios colapsados
OK    búsqueda: máximo 60 caracteres
OK    búsqueda vacía: sin filtro
OK    pocas piezas (≤ 3) y búsqueda sin acentos ni mayúsculas
OK    comodines de LIKE escapados: se busca literal
OK    borrador y publicado por activa; todos sin condiciones
OK    enlaces de filtro conservan la búsqueda
OK    sin admin: No autorizado y no lee ni escribe nada
OK    verificarAdmin falla: No autorizado y nada más
OK    id inválido "": no lee ni escribe
OK    id inválido "pikachu-151": no lee ni escribe
OK    id inválido "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbbx": no lee ni escribe
OK    id inválido "../bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb": no lee ni escribe
OK    producto inexistente: mensaje y sin escribir
OK    copia: BORRADOR, mismos datos, slug -copia, nombre (copia) y SIN fotos
OK    slug ocupado: prueba -copia-2 y -copia-3
OK    9 slugs ocupados: se detiene con mensaje claro
OK    RLS rechaza: No autorizado y no reintenta
OK    nombre de 120: la copia sigue en 120 caracteres
OK    slug de 120: las copias siguen siendo slugs válidos de 120 o menos
OK    slug que se corta justo en un guion: sigue válido
### pruebas/admin/prueba-subida-foto.ts
OK    origen "https://otro-sitio.example": 403, sin leer el cuerpo
OK    origen null: 403, sin leer el cuerpo
OK    origen "null": 403, sin leer el cuerpo
OK    origen "http://tienda.example": 403, sin leer el cuerpo
OK    sin admin: 401, sin leer el cuerpo ni subir
OK    sin Content-Length: 411, sin leer el cuerpo
OK    más de 4 MB + 64 KB declarados: 413 con mensaje claro
OK    Content-Length inválido: 411
OK    formulario ilegible: 400
OK    JPG válido: 200, uuid.jpg, destino del producto y una sola consulta de admin
OK    SVG: 400 y no se sube
OK    bodySizeLimit de las Server Actions: 128 KB (antes 4.5 MB)
OK    subir foto ya no es una Server Action
### pruebas/catalogo/prueba-paginacion.ts
OK    pagina=3 → 3; sin pagina → 1
OK    pagina="0" → 1
OK    pagina="-1" → 1
OK    pagina="1.5" → 1
OK    pagina="abc" → 1
OK    pagina="99999" → 1
OK    pagina="501" → 1
OK    pagina="3e2" → 1
OK    pagina=500 (máximo) se acepta
OK    leerFiltros conserva pagina y orden
OK    fuente local: máximo 48 + 1 por página (14)
OK    la página 2 no repite productos de la página 1
### pruebas/limite/prueba-limite-ip.ts
OK    IPv6: se usa el bloque /64
OK    IPv6: dos direcciones del mismo /64 dan la misma clave
OK    IPv4 (también dentro de IPv6) se usa tal cual
OK    la clave es un HMAC de 64 hex: no contiene la IP y cambia con la IP o el secreto
OK    permitido: a la base solo va el HMAC, nunca la IP
OK    límite superado: rechazado con mensaje claro en español y minutos
OK    menos de un minuto: "espera un momento"
OK    desarrollo, la función no existe (0010 sin aplicar): falla ABIERTO
OK    producción, falla la base: el checkout (crear_pedido) falla CERRADO
OK    producción, falla la base: cotizar falla abierto (no aparta stock)
OK    producción sin LIMITE_IP_SECRETO: checkout cerrado y no consulta
OK    desarrollo sin LIMITE_IP_SECRETO: usa el secreto de desarrollo
OK    sin IP: usa un contador común, no falla
OK    registros sin IP ni HMAC completo (solo 8 caracteres)
OK    límites distintos por cubeta; solo crear_pedido cierra en producción
OK    login: 10 intentos cada 15 min por IP y falla cerrado en producción
OK    Completar pago: 10 por minuto por IP
OK    producción, falla la base: el login falla CERRADO
OK    falla abierto: aviso (warn, no error), una sola vez por cubeta
### pruebas/marca/prueba-marca.ts
OK    el nombre "PokeMart" no está escrito a mano fuera de src/config/marca.ts
OK    con el nombre actual: los textos lo muestran
OK    con otro nombre: ya no aparece el anterior en correos, Mercado Pago, títulos, pie ni emblema
OK    los 3 correos (pago, en proceso, envío): asunto, texto y HTML con el nombre nuevo
OK    orden de Mercado Pago: descripción con el nombre nuevo
OK    títulos de página con el nombre nuevo
OK    pie de página con el nombre nuevo
OK    emblema: nombre accesible con el nombre nuevo (y decorativo por omisión)
OK    sin NEXT_PUBLIC_SITE_URL: robots y sitemap usan el dominio de la marca
OK    con NEXT_PUBLIC_SITE_URL: manda la variable del ambiente
OK    clave del carrito ("tienda.carrito.v1") y cookie ("pedido_pendiente") sin el nombre de la tienda
OK    carrito guardado con el nombre anterior: se mueve a la clave neutral y se borra la vieja
OK    carrito del primer nombre (Holo): también se migra
OK    si ya hay carrito en la clave neutral, manda ese
OK    sin carrito: null
OK    todos los datos del negocio siguen pendientes (15)
OK    correo con datos pendientes: no muestra [PENDIENTE] ni contacto
OK    al llenar correo y WhatsApp en negocio.ts, los correos los muestran
OK    y el pie de página también
OK    datosPendientes ya no los cuenta
### pruebas/pagos/prueba-cancelar.ts
OK    200: cancela aquí
OK    404: cancela aquí
OK    red/429/5xx: NO cancela aquí, reintentar
OK    409 + en proceso: procesa con confirmar_pago y NO cancela
OK    409 + pagada: ya_pagado, no cancela
OK    409 + monto distinto: revisión, no cancela
OK    409 + failed: cancela aquí
OK    409 + canceled: cancela aquí
OK    409 + expired: cancela aquí
OK    409 + consulta falla: reintentar, no cancela
OK    base falla al cancelar: reintentar
OK    pedido ya pagado: no llama a Mercado Pago
OK    pedido inexistente
OK    30 min restantes -> PT29M (margen 1 min)
OK    29:59.5 restantes -> PT28M (redondea hacia abajo)
OK    menos de 5 min útiles -> no crea orden
OK    fecha inválida -> null
OK    barrido 0-60 min: la orden nunca vence después de vence_en - 1 min
OK    5 enlaces buenos aceptados por JS y SQL
OK    16 enlaces malos rechazados por JS y SQL
OK    null y más de 2048 caracteres rechazados
### pruebas/pagos/prueba-correo-pago.ts
OK    sin configurar: no hace nada
OK    no se pudo reclamar (ya enviado/otro servidor): no envía
[correo/pago] pedido=22222222-2222-4222-8222-222222222222 resultado=enviado
OK    envío correcto: reclamar → enviar (llave pedido-pago-<id>) → marcar
OK    envío fallido: libera, no marca
OK    base falla al leer: libera y no lanza
OK    error inesperado: no lanza
OK    HTML escapado
OK    incluye enlace, número y total
OK    sin correo, teléfono ni dirección en el contenido
OK    redirigido: asunto marcado [PRUEBA]
OK    desarrollo: redirige a CORREO_REDIRIGIR_A
OK    producción: ignora CORREO_REDIRIGIR_A
OK    dirección con salto de línea rechazada
OK    vista previa de Vercel (NODE_ENV=production): SÍ redirige
OK    Vercel producción: ignora CORREO_REDIRIGIR_A
OK    Resend: URL, llave de idempotencia y autorización
OK    error 422: solo registra código e id (sin dirección ni llave)
OK    cancelarOrden 200 -> cancelada
OK    cancelarOrden 404 -> no_existe
OK    cancelarOrden 409 -> conflicto
OK    cancelarOrden 429 -> error
OK    cancelarOrden 500 -> error
OK    cancelarOrden 503 -> error
OK    cancelarOrden red -> error
OK    cada intento de cancelar usa una llave distinta
OK    el token de Mercado Pago nunca se registra
OK    procesarOrden pagado: manda correo
OK    procesarOrden pagado_tras_vencer: manda correo
OK    procesarOrden ya_pagado: manda correo
OK    procesarOrden no_aprobado: no manda correo
OK    procesarOrden monto_distinto: no manda correo
OK    procesarOrden pagado_sin_stock: no manda correo
OK    Resend sin respuesta: se corta a los 5 s (5001 ms) y cuenta como fallido
### pruebas/pagos/prueba-correo-proceso.ts
OK    asunto con número de pedido
OK    dice que no se prepara hasta acreditarse y que no pague otra vez
OK    explica qué pasa si se acredita después de vencer (reapartar o reembolsar)
OK    NO promete que las piezas están apartadas
OK    enlace al estado del pedido
OK    sin correo, teléfono ni dirección
OK    se manda una sola vez (reclamo) con llave pedido-proceso-<id>
OK    orden processing → correo en proceso
OK    status_detail in_process → correo en proceso
OK    pago aprobado normal → SOLO correo de pago, NO el de en proceso
OK    pago rechazado → ningún correo
OK    orden recién creada → ningún correo
OK    mp_estado vacío pero MP dice processing: tras consultar ya NO es pagable (no se ofrece Completar pago)
OK    Mercado Pago no responde al pulsar Completar pago: no se considera verificado (no se manda a pagar)
OK    ya guardado en proceso: no consulta otra vez
### pruebas/pagos/prueba-firma.ts
OK    id con mayúsculas firmado en minúsculas -> válida
OK    id firmado tal cual (con mayúsculas) -> inválida (ya no se acepta)
OK    id ya en minúsculas -> válida
OK    otra clave -> inválida
OK    firma inventada -> inválida
OK    sin cabecera x-signature -> inválida
OK    sin clave secreta configurada -> inválida
OK    otro id de orden -> inválida
### pruebas/pagos/prueba-pedido-pendiente.ts
OK    mp_estado null: pagable (con Completar pago)
OK    mp_estado created: pagable (con Completar pago)
OK    mp_estado action_required: pagable (con Completar pago)
OK    mp_estado failed: rechazado, SIN Completar pago
OK    mp_estado canceled: rechazado, SIN Completar pago
OK    mp_estado expired: rechazado, SIN Completar pago
OK    mp_estado processing: en proceso, SIN Completar pago
OK    mp_estado in_process: en proceso, SIN Completar pago
OK    rechazado por vencer: se sigue ofreciendo cancelar
OK    en proceso por vencer: se sigue explicando
OK    pagable con menos de 3 min: ya no se ofrece pagar
OK    enlace de pago inválido: no se ofrece pagar
OK    pedido pagado: sin aviso
OK    resultado: orden processing → en_proceso
OK    resultado sin consultar a MP, mp_estado guardado in_process → en_proceso
OK    resultado: orden failed → sin_cargo (No se hizo ningún cargo)
OK    resultado: action_required → confirmando
OK    resultado: action_required + in_process → en_proceso
OK    resultado: pagado sigue igual
OK    resultado: pagado y luego cancelado por la tienda → cancelado_por_tienda (no "lo estamos revisando")
OK    resultado: pagado sin stock (cancelado sin cobro confirmado) sigue en revisión
OK    estado guardado: in_process / processing / approved según la orden
OK    cancelar con orden fallida (409 de MP): cuenta como éxito y cancela aquí
```

**Además:**
- `npm run build` pasa con el aviso de 27 pendientes.
- Con `next start` en el puerto 3100:
  - responden **200**: `/`, `/catalogo`, `/terminos`, `/privacidad`,
    `/envios-y-devoluciones`, `/preguntas-frecuentes`, `/checkout`,
    `robots.txt` y `sitemap.xml`;
  - `/catalogo/no-existe` responde **404**;
  - `POST /admin/fotos/subir` sin sesión responde 307 a `/login`.

## Lo que te toca

TE TOCA A TI:
1. **Reinicia tu servidor de desarrollo.** El que está corriendo no ve la
   ruta movida de /privacidad y responde 404. En su Terminal, Control + C y
   luego:
   ```
   npm run dev
   ```
2. **Revisa la 0011 y la 0012.** Si me das el visto bueno, las aplico en
   desarrollo, corro sus pruebas (15 y 8) y luego todas las anteriores:
   ```
   open supabase/migrations/0011_anonimizar_pedidos.sql supabase/migrations/0012_permisos_y_politicas.sql
   ```
3. **Prueba en tu navegador** (`npm run dev`, con la consola abierta):
   - **Panel:** busca un producto, prueba el filtro "Pocas piezas" y
     **duplica** un producto. La copia debe abrirse como borrador, sin fotos.
   - **Fotos:** sube una foto (va por la ruta nueva) y prueba "Quitar".
   - **Páginas nuevas:** /envios-y-devoluciones y /preguntas-frecuentes, con
     los datos de Javi en amarillo como `[PENDIENTE]`.
   - **Carrito:** que conserve lo que tenía. Migra solo desde la clave
     anterior.
4. **Celular:** sigue `docs/probar-en-celular.md`, solo en tu Wi-Fi de casa,
   y ciérralo al terminar.
5. **Pídele a Javi los datos de `src/config/negocio.ts`** (te lo dejé como
   lista en el archivo). Con ellos lo lleno en 5 minutos y
   `npm run prelanzamiento` debe bajar a solo los pendientes legales.
6. **Pásale al abogado:**
   - el plazo de conservación (va en `negocio.ts` y en la 0011);
   - los `[PENDIENTE]` legales de /terminos y /privacidad;
   - si hace falta un aviso de cookies (por lo que revisé, no).
7. **Compara el esquema** (opcional, cuando crees un proyecto temporal o el
   de producción): corre `pruebas/comparar-esquema.sql` en los dos y
   compara la fila `TOTAL`.
8. **Decide:**
   - si declaro `jiti` en devDependencies (cambia el lockfile);
   - si quieres el botón "Anonimizar datos" en el panel después de aplicar
     la 0011;
   - si avanzamos con el CSV (`docs/importar-productos.md`).
