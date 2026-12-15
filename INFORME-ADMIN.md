# Informe: bloque 2 (límite por IP, cabeceras, calidad pública, auditoría y producción)

Rama `paso7-admin`, con push hecho. Fecha: 2026-12-15.
- Sin producción ni compras.
- No leí `.env.local` ni ninguna clave.
- Sin merge a main.
- **Migraciones 0009 y 0010 escritas y NO aplicadas.**

Informes anteriores en git: `git show f2dc039:INFORME-ADMIN.md` y anteriores.

## Antes de empezar: dos aclaraciones

- **"0009 aplicada":** tu mensaje la daba como hecha, pero nunca me diste el visto bueno para aplicarla, y el cambio 1 pedía agregarle columnas "aún sin aplicar". **No la apliqué.**
- **"Cookie investigada" y "verificación al pulsar Completar pago":** no recibí antes instrucciones con esos nombres.
  - La verificación quedó resuelta con el cambio 3: "Completar pago" ahora consulta la orden antes de redirigir.
  - Lo que sé de la cookie está en la auditoría (B1) y en el informe anterior.

## Archivos para adjuntar

| Archivo | Qué es |
|---|---|
| `INFORME-ADMIN.md` | Este informe |
| `AUDITORIA.md` | Auditoría de todo el repositorio, con lo corregido y lo pendiente |
| `PRODUCCION.md` | Guía paso a paso para producción, con plan de reversa |
| `supabase/migrations/0009_cancelar_pagado_y_contador.sql` | 0009 (sin aplicar), ahora con el correo "pago en proceso" |
| `supabase/migrations/0010_limite_por_ip.sql` | 0010 (sin aplicar): límite por IP y `admins` sin service_role |
| `supabase/pruebas/0009_prueba.sql` / `0010_prueba.sql` | 15 y 9 pruebas con rollback (sin correr) |
| `pruebas/` y `pruebas/todas.sh` | Todas las pruebas locales (`sh pruebas/todas.sh`) |

## Commits

| Commit | Qué |
|---|---|
| `3ea3d2e` | Pago en proceso: verificación con Mercado Pago, correo en proceso, texto del checkout |
| `62d7cbb` | Límite por IP: 0010 (sin aplicar) y código en checkout, carrito, resultado y espera |
| `5c490f8` | Cabeceras de seguridad |
| `8f9ecc3` | Paginación, 404 real, páginas de error, robots, sitemap, Open Graph y motivo de cancelación |
| `2ab19ff` | PRODUCCION.md |
| `6a46927` | Pruebas locales movidas al repositorio y `pruebas/todas.sh` |
| `985e5c5` | Auditoría (AUDITORIA.md) y sus correcciones |
| (este) | INFORME-ADMIN.md |

Lint, typecheck y build pasaron en cada commit. `2ab19ff` (solo documentación) lo hice antes de correrlos; los corrí justo después y pasaron.

## Cambios al bloque

**1. Correo "tu pago está en proceso".**
- Se manda **una sola vez por pedido** cuando Mercado Pago dice `processing` o `in_process`.
- Usa el reclamo atómico, con columnas y funciones agregadas a la 0009.
- Dice:
  - que el pedido no se prepara hasta que se acredite y que no pague otra vez;
  - que, si se acredita después de vencer, se intenta volver a apartar las piezas y, si ya no hay, se reembolsa;
  - el enlace a `/checkout/resultado?pedido=<id>`.
- No promete piezas apartadas y no lleva nombre, teléfono ni dirección.
- Prueba: un pago aprobado normal **no** lo genera.
- Mientras no apliques la 0009, no sale (el reclamo falla en silencio).

**2. Texto del checkout.** Bajo el correo, solo si el correo está configurado: "Te enviaremos por correo la confirmación del pago y el aviso de envío. Compartimos este correo con Mercado Pago para procesar tu pago."

**3. Pedido #1094.**
- **Qué encontré:**
  - hoy tiene `mp_estado = 'processing'`, pero está `cancelado`: lo canceló pg_cron al vencer;
  - `mp_estado` solo se guarda cuando el webhook o `/checkout/resultado` consultan la orden;
  - si vuelves directo a /carrito antes de eso, el valor sigue vacío y el aviso lo trataba como pagable.
- **Arreglo:**
  - el aviso (como máximo cada 20 s por pedido) y "Completar pago" (siempre) **consultan la orden en Mercado Pago**, que guarda su estado, antes de ofrecer o abrir el pago;
  - si Mercado Pago no responde al pulsar "Completar pago", no se manda a pagar;
  - un `status_detail = in_process` se guarda como `in_process` (antes podía quedar `action_required`).
- **Riesgo abierto:** `liberar_pedidos_vencidos` cancela pedidos aunque tengan un pago en proceso. Si luego se acredita, queda `pagado_tras_vencer` o va a revisión. Decide si la liberación debe esperar a esos pedidos.

**4. Prueba B.** No doy por cierta la causa del reintento hasta ver el resultado con OTHE (`[pagos/diagnostico] status=…`). Lo anoté así en CLAUDE.md.

**5. Tu correo.** Revisé de nuevo solo los de Resend con "[PRUEBA] PokeMart":
- siguen siendo **2**, de los pedidos #1066 y #1068, uno por pedido pagado y sin duplicados;
- ninguno trae nombre, teléfono ni dirección;
- #1031 está pagado sin correo porque se pagó antes de que existiera.

Confirmo lo que dijiste.

## Bloque 2

**1. Límite por IP (0010, sin aplicar)**
- **Cómo funciona:** tabla de contadores por (HMAC de la IP, cubeta, ventana) y `rate_limit_check` (security definer, solo `service_role`), que devuelve si está permitido y los segundos para reintentar. Limpieza cada hora con pg_cron.
- **Privacidad:** la IP nunca se guarda en claro: se guarda HMAC-SHA256 con `LIMITE_IP_SECRETO` (en `.env.example` solo el nombre). En IPv6 se agrupa por bloque /64.
- **De dónde sale la IP:** en Vercel, de `x-real-ip` (la pone Vercel), con respaldo en el primer valor de `x-forwarded-for`. En local, de `x-forwarded-for` o "local".
- **Cubetas:**
  - crear pedido: 5 cada 10 min;
  - cotizar: 60 por minuto;
  - resultado: 30 por minuto;
  - espera: 40 por minuto;
  - login: 10 cada 15 min (de la auditoría);
  - "Completar pago": 10 por minuto (de la auditoría).
- **Si falla:** falla abierto con un registro (una vez por cubeta); en producción, crear pedido y login fallan cerrado.
- **Mensaje:** "Demasiados intentos, espera…".
- **`/privacidad`:** agregué que se guarda un identificador cifrado de la IP por 24 horas.
- **Importante:** sin la 0010, en producción el checkout y el login quedan cerrados. Hay que aplicarla antes de lanzar.

**2. Cabeceras de seguridad**
- **Qué agregué:**
  - CSP: scripts y estilos propios; imágenes propias y del Storage de Supabase; `frame-ancestors 'none'`; `form-action` con Mercado Pago;
  - X-Frame-Options DENY, nosniff, Referrer-Policy y Permissions-Policy;
  - HSTS solo en producción, y sin `X-Powered-By`.
- **Probado con `next start`:** 9 páginas con la CSP y sin recursos externos. Tu servidor de desarrollo tiene la CSP de desarrollo, con `unsafe-eval` y websockets.
- **Sin probar en un navegador:** en esta Mac no hay Chrome ni Playwright y no instalé nada. Revísalo tú (abajo).

**3. Calidad pública**
- **Paginación real:** 48 por página, con Anterior y Siguiente.
- **404 real** para productos inexistentes o inactivos. `NextResponse.rewrite` no respeta el código, así que el proxy pide la página "no disponible" y responde 404.
- **Páginas de error y 404** en español, sin detalles técnicos.
- **`robots.txt` y `sitemap.xml`.**
- **Metadata y Open Graph**, con imagen del producto.
- **`motivo_cancelacion`** en el detalle del pedido del panel. Tolera que la 0009 no esté aplicada.
- **`/terminos` y `/privacidad`** siguen con `noindex` hasta que lo digas (anotado).

**4. Auditoría de todo el repositorio** (`AUDITORIA.md`)
- **Resultado:** sin hallazgos críticos ni altos; 5 medios, 5 bajos y 6 informativos.
- **Corregido:**
  - cookie de sesión `httpOnly`, `secure` y de 7 días;
  - límite en el login y en "Completar pago";
  - `service_role` sin permisos sobre `admins`, dentro de la 0010;
  - URL interna del 404 en Vercel;
  - `CORREO_REDIRIGIR_A` en vistas previas.
- **Pendiente:**
  - aplicar la 0010;
  - MFA y contraseñas filtradas;
  - una sola variante de firma;
  - subir fotos fuera de las Server Actions públicas;
  - plazo de conservación de datos;
  - firmar la cookie del pedido (dudoso).
- **Sin problemas:** `npm audit` dio 0 vulnerabilidades y no hay secretos en el historial.

**5. `PRODUCCION.md`:** Supabase con verificación de cada migración, admin de Javi, Storage, MFA, Vercel (tabla de variables solo con nombres), dominio, Mercado Pago real, Resend con dominio verificado y sin seguimiento, catálogo real, pruebas con dinero real y plan de reversa.

**6. Tag `paso7-ok`: NO lo creé.**
- Pasan las 252 pruebas locales, lint, typecheck y build.
- Las pruebas SQL de la 0009 (15) y la 0010 (9) no se pueden correr hasta aplicar esas migraciones.
- Lo creo cuando pasen.

## Resultados de las pruebas locales, línea por línea (252/252 OK)

```
### pruebas/admin/prueba-etapa-b.ts
OK    firmas JPG, PNG y WebP reconocidas
OK    AVIF reconocido (marca principal o compatible)
OK    SVG, HTML y vacío rechazados
OK    sin admin: No autorizado y no lee ni sube nada
OK    SVG declarado: rechazado
OK    SVG disfrazado de PNG: rechazado por los bytes y el mensaje dice los formatos aceptados
OK    HTML con extensión .jpg: rechazado
OK    WebP real con extensión .jpg: aceptado como uuid.webp con content-type image/webp
OK    WebP real con extensión .png: aceptado como uuid.webp con content-type image/webp
OK    PNG con extensión .jpg: aceptado como uuid.png
OK    WebP sin tipo declarado por el navegador: aceptado
OK    JPG en CMYK: aceptado como JPG
OK    HEIC (iPhone): rechazado con mensaje que explica cómo exportar a JPG
OK    registro del rechazo: formato, primeros bytes y tamaño, SIN nombre de archivo
OK    archivo de texto (por ejemplo un CSV) rechazado: el registro NO guarda sus primeros bytes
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
OK    Resend sin respuesta: se corta a los 5 s (5004 ms) y cuenta como fallido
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
OK    firmado tal cual -> tal_cual
OK    firmado en minúsculas -> minusculas
OK    id ya en minúsculas -> tal_cual
OK    otra clave -> inválida
OK    firma inventada -> inválida
OK    verificarFirma sigue igual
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

**En tu `npm run dev`:**
- `/`, `/catalogo`, `/catalogo?pagina=2`, un producto existente, `/carrito`, `/checkout`, `/login`, `/privacidad`, `/robots.txt` y `/sitemap.xml` responden 200.
- `/catalogo/no-existe` y `/ruta-inexistente` responden **404**.
- `/admin` sin sesión responde 307 a `/login`.

**Con `next start` (build de producción local):** los 404 llevan CSP y `noindex`, y un producto existente responde 200.

**En la base:** no corrí SQL que cambie nada. Solo consultas de lectura sobre el pedido #1094 (estado, `mp_estado` y fechas, sin datos personales).

## Lo que te toca

TE TOCA A TI:
1. **Revisa la 0009 y la 0010.** Dime si las aplico en desarrollo; después corro sus 24 pruebas y todas las anteriores, y si todo pasa creo el tag `paso7-ok`:
   ```
   open supabase/migrations/0009_cancelar_pagado_y_contador.sql supabase/migrations/0010_limite_por_ip.sql
   ```
2. **Agrega `LIMITE_IP_SECRETO` a tu `.env.local`:** pega en esa línea la salida de `openssl rand -hex 32` y reinicia `npm run dev`. Ya que lo abres: `chmod 600 .env.local`.
3. **Revisa en tu navegador** con `npm run dev`, con la consola abierta (Cmd+Opción+I), que no salgan errores "Content Security Policy" en estos casos:
   - agregar al carrito;
   - el checkout hasta Mercado Pago;
   - el panel: entrar, editar un producto y subir una foto;
   - los botones del carrito.
4. **Vuelve a iniciar sesión** en el panel: cambié la cookie de sesión, así que la anterior puede dejar de servir.
5. **Prueba B con titular OTHE** (guía): pégame `[pagos/diagnostico] … status=…`. Así confirmamos qué estado deja un rechazo.
6. **Pago en proceso** (titular `CONT`): revisa el aviso de /carrito, la página de resultado y el correo "[PRUEBA] … está en proceso". El correo solo sale después de aplicar la 0009.
7. **Lee `PRODUCCION.md`.** Cuando quieras quitar el `noindex` de las páginas legales, dímelo.
8. **Decide** si `liberar_pedidos_vencidos` debe esperar a los pedidos con pago en proceso (caso #1094).
