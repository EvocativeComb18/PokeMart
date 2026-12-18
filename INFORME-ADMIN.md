# Informe: bloque 2026-12-18 (migraciones desde cero, 0011 y 0012 en desarrollo, 0013, datos de Javi, envío gratis, devoluciones)

Rama `paso7-admin`, con push hecho. Fecha: 2026-12-18.
- Sin producción ni compras.
- No leí `.env.local`.
- Sin merge a main.
- Nunca usé `supabase login`, `link`, `db push` ni `--linked`.

Informes anteriores en git: `git show 28c777f:INFORME-ADMIN.md` y anteriores.

## Resumen

- **Migraciones desde cero:**
  - Supabase local (Docker y CLI 3.6.0) aplicó **0001 a 0013 sin errores**;
  - pasaron las **148 pruebas SQL**;
  - el esquema es igual al de desarrollo, salvo permisos que dependen de las
    opciones del proyecto (detalle abajo).
- **0011 y 0012 aplicadas en desarrollo**, con md5 idéntico al archivo. Pasan
  sus pruebas (15 y 8) y todas las anteriores: **141/141**.
- **0013:** escrita y probada **solo en la base local**, sin aplicar en
  desarrollo. Le quité la instrucción global.
- **Script nuevo `pruebas/verificar-permisos.sql`:**
  - desarrollo: **0 FALLA**;
  - base nueva sin la 0013: 11 FALLA;
  - base nueva con la 0013: 0 FALLA.
- **Datos de Javi:** puse solo razón social y correo de contacto; RFC en
  `null`. No escribí domicilio, CURP, teléfono ni nada del SAT.
- **Envío gratis:** solo el análisis (abajo).
- **Devoluciones:** borrador en /terminos y /envios-y-devoluciones, marcado
  como pendiente de revisión legal.
- **`jiti`:** declarado.
- **Pruebas locales:** las 314 pasan, igual que lint, typecheck y build.

## 1. Docker, Supabase local y migraciones desde cero

- **Supabase CLI 3.6.0**, instalada con Homebrew a nivel de la Mac
  (`brew install supabase/tap/supabase`). No está en `package.json`.
- **Carpeta de prueba:** `~/pokemart-local-test`, fuera del repo, con:
  - su `supabase/config.jsonc` y `.temp`;
  - las migraciones 0001 a 0013 copiadas, con md5 idénticos a los del repo y
    a los de desarrollo;
  - una `seed.sql` solo local: un admin de prueba y los 3 productos de
    ejemplo que usan las pruebas, con los mismos datos que desarrollo.
- **Lo que no entró al repo:**
  - un `supabase --version` que corrí desde el repo creó
    `supabase/.temp/cli-latest` (solo dice "v3.6.0"). Lo borré; no entró a
    git;
  - el repo no tiene `config.toml` ni `.temp`.
- **Arranque:** `supabase start` solo con base de datos, Auth, Storage, API y
  Kong.
- **Reinicios:** varios `supabase db reset`, todos con destino
  `"kind":"local"`:
  - 0001–0012: las 141 pruebas OK;
  - 0001–0010: comparación con desarrollo antes de aplicar la 0011;
  - 0001–0013: **148 pruebas OK**;
  - 0001–0012 sin la 0013: para guardar el esquema y probar el script de
    permisos.
- **Al terminar:** `supabase stop`; no quedan contenedores corriendo.
- **Espacio:** las imágenes de Supabase ocupan unos **3.66 GB**, más 79 MB de
  volúmenes.

| Imagen | Tamaño |
|---|---|
| postgres 17.12 | 1.61 GB |
| storage-api | 1.12 GB |
| realtime | 0.59 GB |
| kong | 0.21 GB |
| gotrue | 0.09 GB |
| postgrest | 0.04 GB |

  - Realtime se descargó aunque lo excluí.
  - La imagen `so2` (464 MB) ya estaba antes y no es de esto.
  - Para liberar el espacio: `docker image prune -a` (borra **todas** las
    imágenes que no se usen) o, desde Docker Desktop, borra las imágenes
    `public.ecr.aws/supabase/*`.

### Comparación: base nueva contra desarrollo, las dos con 0001–0012 (`pruebas/comparar-esquema.sql`)

| Categoría | Resultado |
|---|---|
| Columnas (82), restricciones (69), índices (19), RLS (7), políticas (12), permisos de tablas (21), disparadores (2) | **Idénticos** |
| Extensiones (6, pg_cron incluido), tareas de pg_cron (3), bucket `productos` | **Idénticos** |
| Código de las 29 funciones (md5 de cada una) | **Idéntico** |
| `rls_auto_enable` y el disparador de eventos `ensure_rls` | Solo en desarrollo: los crea una **opción de Supabase**. Ninguna migración los necesita, porque todas activan RLS a mano. |
| Permisos de las secuencias `pedidos_numero_seq`, `pedido_items_id_seq` y `pedidos_eventos_id_seq` | **Diferencia:** en la base nueva, anon, authenticated y service_role tienen usage, select y update; en desarrollo, nada. Vienen de los **permisos por omisión** (opción de exponer automáticamente lo nuevo). |
| `es_url_checkout_mp` | **Diferencia:** en la base nueva la ejecuta service_role; en desarrollo, nadie. |
| `is_admin()` | **Diferencia:** en la base nueva también service_role; en desarrollo, solo authenticated. |
| Funciones de disparador | Iguales en las dos: `productos_actualizar_updated_at` abierta (no es un riesgo) y `pedidos_actualizar_actualizado_en` cerrada. |

**Otras dependencias de cosas hechas a mano:**
- 0001 a 0004 no aparecen en `supabase_migrations` de desarrollo, porque se
  corrieron a mano.
- 0001 usa `auth.users`, así que solo funciona en Supabase.

## 2. 0013 (permisos explícitos): escrita, probada en la base local, NO aplicada en desarrollo

Partes 1 a 4: revisadas por ti, sin cambios.
1. Las 3 secuencias, sin permisos para la API.
2. `es_url_checkout_mp`, sin API.
3. `is_admin`, solo authenticated.
4. Funciones de disparador, sin permiso de ejecutar.

Parte 5: permisos por omisión de lo que cree `postgres` en `public`.
- Tablas, secuencias y funciones nuevas quedan sin permisos directos para
  anon, authenticated y service_role.
- **Quité la instrucción global** (`alter default privileges for role
  postgres revoke execute on functions from public`).

**Por qué la quité.** En Postgres, cualquier función nueva la puede ejecutar
PUBLIC (todos), y eso **no se puede quitar solo para un esquema**: lo
comprobé en la base local. La instrucción tendría que ser global, y entonces:
- **afecta a todo lo que cree `postgres` en cualquier esquema**, incluidas las
  funciones que alguien cree después desde el SQL Editor o el panel de
  Supabase: quedarían sin acceso para la API sin que nadie lo note;
- **no afecta a las funciones de Supabase:** las crean otros roles
  (`supabase_admin`, `supabase_auth_admin`, `supabase_storage_admin`), y las
  instrucciones de este tipo solo valen para el rol que se nombra;
- **extensiones:** en Supabase, `postgres` no es superusuario (lo verifiqué
  en local) y solo puede crear extensiones "de confianza", cuyos objetos
  quedan a nombre del superusuario. En la práctica no les afectaría, pero no
  lo puedo garantizar para cualquier extensión futura;
- **no cambia nada existente.** Se podía revertir con `alter default
  privileges for role postgres grant execute on functions to public`.

**Lo que se hace en su lugar** (ya es la regla de todas las migraciones):
cada función nueva lleva su `revoke execute ... from public`, y
`verificar-permisos.sql` marca FALLA si alguna queda abierta.

**Pruebas:** `0013_prueba.sql` (7) pasa en la base local. Entre ellas, que el
admin sigue editando productos (el disparador funciona) y que crear pedidos y
eventos sigue funcionando sin permisos en las secuencias.

### La alternativa: proyecto con la exposición automática apagada, más el script de verificación

1. Al crear el proyecto de producción, dejar **apagada** la opción de la API
   que expone automáticamente las tablas y funciones nuevas, igual que en
   desarrollo. Con eso, una base nueva queda como desarrollo, sin la 0013.
2. Después de correr las migraciones, correr **`pruebas/verificar-permisos.sql`**
   (solo lee). Compara cada permiso de la API con una lista explícita de lo
   permitido:
   - permisos de tablas por rol;
   - ningún permiso en secuencias;
   - cada función con sus roles exactos, y nunca PUBLIC;
   - RLS activado en todas las tablas;
   - `search_path` fijo en las funciones security definer;
   - el bucket y las 3 tareas de pg_cron.

   La última fila debe decir **`RESUMEN: 0 FALLA`**.
3. Si sale alguna FALLA (por ejemplo, la opción quedó encendida), se corre la
   0013 y se vuelve a verificar.

**Resultados del script:**

| Base | Resultado |
|---|---|
| Desarrollo (hoy) | **0 FALLA**, 1 AVISO (`productos_actualizar_updated_at`, función de disparador), 95 OK |
| Base nueva con 0001–0012 | **11 FALLA**: las 9 de secuencias, `es_url_checkout_mp` e `is_admin` |
| Base nueva con 0001–0013 | **0 FALLA**, 0 AVISO, 94 OK |

**Mi recomendación:** las dos cosas a la vez, porque no se estorban:
- crear producción con la opción apagada y verificar con el script;
- aplicar la 0013, que deja escrito en git lo que hoy depende de una casilla.

Si prefieres no aplicarla, basta con la opción apagada y 0 FALLA en el
script.

## 3. 0011 y 0012 en desarrollo

- **0011:** aplicada; md5 guardado `b382a20bed3a35804390c05c43e1713d`, igual
  al del archivo.
- **0012:** aplicada en el segundo intento, después de que aprobaste la
  confirmación del conector de Supabase en esta conversación; md5
  `0998c55027d78dd81e9fc38b60e59784`, igual al del archivo.
- **El primer intento de la 0012** (2026-12-17) no se aplicó: nadie respondió
  la confirmación a tiempo. Comprobé que no quedó nada a medias.
- **Pruebas:** en desarrollo pasaron las **141** (resultados abajo).

## 4. Datos de Javi

En `src/config/negocio.ts` puse **solo** tres valores:
- `razonSocial = "Javier Zorrilla Barroeta"`;
- `correoContacto = "contacto@pokemart.com.mx"`;
- `rfc = null`, con un comentario: no se publica en el sitio.

Lo demás sigue en `pendiente()`. No escribí domicilio, CURP, teléfono ni
nada de las constancias del SAT. Una prueba nueva revisa que `negocio.ts` no
tenga ningún CURP ni RFC.

**Dónde se ve ya:**
- el nombre de Javi en /terminos y /privacidad;
- el correo de contacto en el pie, en los tres correos ("¿Dudas? Escríbenos
  a contacto@pokemart.com.mx.") y en las páginas.

El RFC no aparece en ninguna página. `npm run prelanzamiento` bajó a **29
pendientes**, contando los nuevos del borrador de devoluciones.

**Ojo:**
- Dos pruebas locales revisaban que en los correos no hubiera ninguna "@",
  para que no se colara el correo del comprador. Ahora permiten solo el
  correo de la tienda y siguen exigiendo que no aparezca ningún otro.
- No toqué el dominio (`MARCA.dominio` sigue en `null`) aunque el correo sea
  de `pokemart.com.mx`. Dime si ese es el dominio de la tienda.

## 5. Envío gratis arriba de un monto: análisis (sin implementar)

**Hoy, el envío lo decide el código, no la base:**
- `src/lib/envio.ts` define `ENVIO_FIJO_CENTAVOS` ($150, provisional), y
  `costoEnvioCentavos()` cobra esa tarifa si hay productos;
- el servidor se la pasa a `crear_pedido` como `p_envio_centavos`
  (`src/lib/pedidos/pedidos.ts:40`);
- `crear_pedido` calcula el **subtotal con los precios de la base**, guarda
  el envío tal como le llega y cuadra el total.

**El problema:** el envío gratis depende del subtotal, y el subtotal real
solo lo sabe la base al crear el pedido. El código solo tiene la cotización
del carrito, que no es un compromiso. Si un precio cambia entre la
cotización y el pedido, el código podría decidir mal (envío gratis por
debajo del monto, o cobrado por encima).

**Por eso la decisión tiene que tomarla `crear_pedido`, y hace falta una
migración: sería la 0014**, porque la 0013 ya está ocupada.

| Dónde | Qué cambiaría |
|---|---|
| **SQL (0014)** | `crear_pedido` recibe un parámetro nuevo `p_envio_gratis_desde_centavos integer default null`. Si el subtotal calculado por la base llega a ese monto, guarda `envio_centavos = 0`; si no, la tarifa. Como cambia la firma, se borra la versión de 4 parámetros y se crea la de 5, con sus `revoke`/`grant`. El parámetro opcional mantiene funcionando las llamadas de 4 argumentos de todas las pruebas SQL. **Alternativa:** guardar el monto en una tabla de ajustes, como `ajustes_privacidad`, para que Javi lo cambie sin desplegar. |
| **Código** | `src/lib/envio.ts`: agregar `ENVIO_GRATIS_DESDE_CENTAVOS: number \| null` (null = sin envío gratis, PENDIENTE de Javi) y `costoEnvioCentavos(subtotal)`. `cotizar.ts`, con la misma regla para el carrito (solo informativa). `pedidos.ts`, para pasar el monto a `crear_pedido`. La orden de Mercado Pago ya omite la línea de envío cuando vale 0 (`checkout/acciones.ts:121`). |
| **Textos** | **Carrito y checkout:** "Envío: Gratis" cuando aplique, y "Te faltan $X para envío gratis" cuando no. **/envios-y-devoluciones, preguntas frecuentes y /terminos:** "Envío gratis en compras desde $X; si no, $150". **Correo de pago:** "Envío: Gratis" en lugar de "$0.00". |
| **Pruebas** | **SQL (0014):** justo en el monto, un centavo abajo, sin monto (null), un cambio de precio entre la cotización y el pedido, y que el total cuadre. **Locales:** `costoEnvioCentavos`, cotización y textos. |

**Falta:** el monto, que lo decide Javi, y si quieres el monto en el código o
en una tabla de ajustes.

## 6. Política de devoluciones (borrador)

- **El componente** `src/components/politica-devoluciones.tsx` se muestra en
  /terminos (sección 8) y en /envios-y-devoluciones.
- **Mientras `casosDevolucion` siga pendiente**, muestra un recuadro **"BORRADOR
  de política de devoluciones, pendiente de revisión legal"** con:
  1. **Producto dañado o distinto:** avisar dentro de los días de
     `diasParaReportarProblema` (pendiente), al correo de contacto, con fotos.
     Queda `[PENDIENTE]` qué solución se da, quién paga el regreso y en
     cuánto tiempo se reembolsa.
  2. **Arrepentimiento de un producto sellado:** se puede devolver sin abrir
     ni usar, en su empaque original, dentro de los **5 días hábiles**
     siguientes a recibirlo. Queda `[PENDIENTE]` quién paga el regreso, cómo
     se entrega y en cuánto tiempo se reembolsa.
  3. `[PENDIENTE]` qué aplica a las cartas sueltas.
- **Lo que ya no está:** el texto anterior de "Aceptamos devoluciones en
  estos casos: [PENDIENTE]".
- **En ningún texto dice que no haya cambios ni devoluciones** (lo revisé con
  `grep`).
- **Cuando se apruebe la política,** se llenan `casosDevolucion` y
  `condicionesDevolucion` en `negocio.ts` y el borrador desaparece solo.
- **`npm run prelanzamiento`** ahora también revisa los componentes y avisa
  que la política sigue en borrador.

## 7. jiti

- **Qué cambió:** `npm install --save-dev "jiti@^2.7.0"`. En `package.json`,
  una línea en devDependencies. En `package-lock.json`, **una sola línea**:
  la misma dependencia en la lista de la raíz. La versión resuelta sigue
  siendo 2.7.0, la misma que ya llegaba por eslint y tailwind; no se
  descargó ningún paquete nuevo.
- **Para qué sirve:** si eslint o tailwind dejan de depender de jiti, el
  `prebuild` (que la usa) sigue funcionando en Vercel.
- **Aviso de npm:** salieron 2 alertas, solo en herramientas de desarrollo
  (`cross-spawn`, crítica pero solo en Windows, y `minimatch`, baja), las
  dos dentro de eslint. **`npm audit --omit=dev`: 0 vulnerabilidades** en lo
  que llega a producción. No vienen de jiti y no corrí `npm audit fix` sin tu
  permiso.
- **Después del cambio:** lint, typecheck, las 314 pruebas locales y el build
  pasan.

## 8. Anonimizar sin botón (tu decisión)

Agregué la sección **10 de `PRODUCCION.md`**. Desde el SQL Editor,
`anonimizar_pedido()` no funciona, porque exige la sesión de un admin.
`pedido_anonimizar_datos(<id>, null)` sí funciona, pero tiene dos problemas:
- **se salta todas las revisiones** (estado, revisión abierta y tiempo);
- deja el evento con el texto "depuración automática por plazo".

El procedimiento escrito:
1. **Revisar** el pedido con una consulta de solo lectura.
2. **Anonimizar** con las mismas condiciones dentro del `WHERE`: si no se
   cumplen, no hace nada. Validé la sintaxis con `EXPLAIN` en desarrollo,
   sin ejecutarlo.
3. **Comprobar** el resultado.

Recuerda que Mercado Pago y Resend guardan sus propias copias del correo.

## Commits

| Commit | Qué | Verificación |
|---|---|---|
| (este) | 0013 (sin la parte global) y su prueba; `verificar-permisos.sql`; datos de Javi; borrador de devoluciones; prelanzamiento en componentes; `jiti`; pruebas ajustadas; CLAUDE.md, PRODUCCION.md e informe | lint, typecheck, 314 pruebas locales, build y `next start` (páginas con 200) |

## Resultados de las pruebas SQL en DESARROLLO, línea por línea (2026-12-18, después de aplicar 0011 y 0012): 141/141

```
### 0012 (8/8)
OK    1. rls_auto_enable: sin permiso para public, anon ni authenticated
OK    2. tabla nueva: ensure_rls le sigue activando RLS
OK    3. una política de lectura para anon y una para authenticated (1/1)
OK    4. authenticated: activa o (select is_admin()); anon: activa
OK    5. anon: 0 inactivos y ve los 14 activos
OK    6. anon no ve el borrador ni buscándolo por id
OK    7. usuario sin rol admin: 0 inactivos, 14 activos
OK    8. admin: ve todos, también el borrador (17)
### 0011 (15/15)
OK    1. anonimizar_pedido: solo authenticated (3/3)
OK    2. depuración, núcleo y ajustes: sin acceso desde la API (3/3)
OK    3. usuario sin rol admin: no_autorizado y nada cambia
OK    4. pendiente y pagado sin enviar: no_permitido y datos intactos (no_permitido/no_permitido)
OK    5. pedido en revisión: en_revision (en_revision)
OK    6. pedido inexistente: no_existe
OK    6b. recién enviado o cancelado con orden de MP reciente: muy_reciente (muy_reciente/muy_reciente)
OK    7. enviado: datos personales borrados; montos, productos, paquetería y estado intactos
OK    8. anonimizar otra vez: ya_anonimizado y un solo evento
OK    9. evento datos_anonimizados del admin, sin datos personales
OK    10. cancelado: anonimizado, también el motivo escrito
OK    11. plazo vacío (pendiente): la depuración no toca nada
OK    12. plazo 365 días: solo el pedido cerrado y viejo (1), evento sin admin
OK    13. plazo < 30 días rechazado; otros eventos siguen exigiendo admin (2/2)
OK    14. pg_cron diario; funciones security definer con search_path vacío
### admin_productos_rls (8/8)
OK    1. anon no puede insertar productos
OK    2. anon no ve borradores
OK    3. usuario sin rol admin no puede insertar
OK    4. usuario sin rol admin: no ve el borrador ni lo edita (0 filas)
OK    5. admin ve borradores
OK    6. admin crea un producto como borrador
OK    7. admin con updated_at viejo: no guarda (0 filas)
OK    8. admin edita y publica con el updated_at actual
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
OK    1. 3 permitidas, la 4a rechazada con segundos para reintentar (5 s)
OK    2. otra clave (otra IP) sigue permitida
OK    3. otra cubeta de la misma IP sigue permitida
OK    4. en la ventana siguiente vuelve a permitir
OK    5. clave que no es HMAC, cubeta rara o ventana enorme: datos_invalidos (3/3)
OK    6. permisos: solo service_role ejecuta; nadie lee la tabla (4/4)
OK    7. la tabla rechaza una IP en claro (solo HMAC de 64 hex)
OK    8. pg_cron: limpieza cada hora de filas de más de 1 día
OK    9. service_role sin permisos sobre public.admins
```

## Resultados de las pruebas SQL en la BASE LOCAL creada desde cero (0001–0013), línea por línea: 148/148

```
===== 0003_pedidos_prueba.sql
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
===== 0005_prueba.sql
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
===== 0006_prueba.sql
OK    1. libera los 2 pedidos vencidos pendientes (2)
OK    2. A y B quedan cancelados
OK    3. stock devuelto y sumado por producto (Pikachu y Lugia)
OK    4. no toca pedidos pagados ni sin vencer
OK    5. sin vencidos: 0 y nada cambia (0)
OK    6. productos bloqueados juntos en orden por id; security definer y search_path vacío
OK    7. pg_cron: una tarea activa cada 5 minutos
OK    8. permisos: anon/authenticated no; service_role sí (3/3)
OK    9. liberado por vencimiento = cancelado a mano (estado, cancelado_en, stock)
===== 0007_prueba.sql
OK    1. pedido pagado sin revisión: se reclama una sola vez
OK    2. pedido enviado: no se puede reclamar el correo
OK    3. pedido pagado en revisión: no se puede reclamar el correo
OK    4. pedido sin pagar: no se puede reclamar el correo
OK    5. reclamo colgado se retoma; ya enviado no se vuelve a reclamar
OK    6. permisos: anon/authenticated no; service_role sí (3/3)
===== 0008_prueba.sql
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
===== 0009_prueba.sql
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
OK    12. contador por_enviar exige mp_estado approved (0)
OK    13. correo en proceso: solo con processing guardado, una sola vez
OK    14. pago aprobado: no se reclama el correo en proceso
OK    15. correo en proceso: solo service_role (3/3)
===== 0010_prueba.sql
OK    1. 3 permitidas, la 4a rechazada con segundos para reintentar (422 s)
OK    2. otra clave (otra IP) sigue permitida
OK    3. otra cubeta de la misma IP sigue permitida
OK    4. en la ventana siguiente vuelve a permitir
OK    5. clave que no es HMAC, cubeta rara o ventana enorme: datos_invalidos (3/3)
OK    6. permisos: solo service_role ejecuta; nadie lee la tabla (4/4)
OK    7. la tabla rechaza una IP en claro (solo HMAC de 64 hex)
OK    8. pg_cron: limpieza cada hora de filas de más de 1 día
OK    9. service_role sin permisos sobre public.admins
===== 0011_prueba.sql
OK    1. anonimizar_pedido: solo authenticated (3/3)
OK    2. depuración, núcleo y ajustes: sin acceso desde la API (3/3)
OK    3. usuario sin rol admin: no_autorizado y nada cambia
OK    4. pendiente y pagado sin enviar: no_permitido y datos intactos (no_permitido/no_permitido)
OK    5. pedido en revisión: en_revision (en_revision)
OK    6. pedido inexistente: no_existe
OK    6b. recién enviado o cancelado con orden de MP reciente: muy_reciente (muy_reciente/muy_reciente)
OK    7. enviado: datos personales borrados; montos, productos, paquetería y estado intactos
OK    8. anonimizar otra vez: ya_anonimizado y un solo evento
OK    9. evento datos_anonimizados del admin, sin datos personales
OK    10. cancelado: anonimizado, también el motivo escrito
OK    11. plazo vacío (pendiente): la depuración no toca nada
OK    12. plazo 365 días: solo el pedido cerrado y viejo (1), evento sin admin
OK    13. plazo < 30 días rechazado; otros eventos siguen exigiendo admin (2/2)
OK    14. pg_cron diario; funciones security definer con search_path vacío
===== 0012_prueba.sql
OK    1. rls_auto_enable no existe en este proyecto (nada que quitar)
OK    2. sin disparador ensure_rls en este proyecto (nada que revisar)
OK    3. una política de lectura para anon y una para authenticated (1/1)
OK    4. authenticated: activa o (select is_admin()); anon: activa
OK    5. anon: 0 inactivos y ve los 3 activos
OK    6. anon no ve el borrador ni buscándolo por id
OK    7. usuario sin rol admin: 0 inactivos, 3 activos
OK    8. admin: ve todos, también el borrador (4)
===== 0013_prueba.sql
OK    1. secuencias sin permisos para anon, authenticated ni service_role (0 con permiso)
OK    2. es_url_checkout_mp sin API; is_admin solo authenticated
OK    3. funciones de disparador sin permiso de ejecutar para la API
OK    4. el admin edita un producto y el disparador actualiza updated_at
OK    5. crear_pedido como service_role: número e items con sus secuencias
OK    6. evento del panel con su secuencia (admin_marcar_enviado)
OK    7. tablas y secuencias nuevas cerradas; funciones nuevas sin permisos directos para la API
===== admin_productos_rls_prueba.sql
OK    1. anon no puede insertar productos
OK    2. anon no ve borradores
OK    3. usuario sin rol admin no puede insertar
OK    4. usuario sin rol admin: no ve el borrador ni lo edita (0 filas)
OK    5. admin ve borradores
OK    6. admin crea un producto como borrador
OK    7. admin con updated_at viejo: no guarda (0 filas)
OK    8. admin edita y publica con el updated_at actual
```

## Resultados de las pruebas locales, línea por línea: 314/314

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
OK    correo de envío: sin correo, teléfono ni dirección (solo el contacto de la tienda)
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
OK    razón social y correo llenos, RFC null (no se publica); 12 datos siguen pendientes
OK    negocio.ts sin CURP, RFC ni domicilio fiscal escritos
OK    correos: muestran el correo de contacto, nunca [PENDIENTE] ni el WhatsApp pendiente
OK    pie: correo de contacto y sin WhatsApp mientras siga pendiente
OK    al llenar el WhatsApp en negocio.ts, los correos lo muestran
OK    y el pie de página también
OK    datosPendientes ya no lo cuenta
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
OK    sin correo, teléfono ni dirección (solo el contacto de la tienda)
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

## Lo que te toca

TE TOCA A TI:
1. **Decide sobre la 0013:**
   - aplicarla en desarrollo (yo corro sus 7 pruebas y luego
     `verificar-permisos.sql`);
   - o dejarla solo para un proyecto que se cree con la exposición
     automática encendida.

   Para revisarla:
   ```
   open supabase/migrations/0013_permisos_explicitos.sql pruebas/verificar-permisos.sql
   ```
2. **Envío gratis:** el monto (que lo dé Javi) y si lo quieres en el código o
   en una tabla de ajustes. Con eso escribo la 0014, sin aplicar, y los
   cambios de código y textos.
3. **¿`pokemart.com.mx` es el dominio de la tienda?** Si sí, lo pongo en
   `src/config/marca.ts`.
4. **Pásale a la persona abogada:**
   - el borrador de devoluciones (/terminos sección 8 y
     /envios-y-devoluciones);
   - los `[PENDIENTE]` legales;
   - el plazo de conservación.
5. **Revisa en tu navegador** (`npm run dev`): /terminos,
   /envios-y-devoluciones, /privacidad y el pie, con el nombre de Javi, el
   correo de contacto y el recuadro amarillo del borrador.
6. **Espacio en disco** (opcional): las imágenes de Supabase ocupan unos
   3.66 GB. Si no vas a volver a probar en local, bórralas desde Docker
   Desktop (las que empiezan con `public.ecr.aws/supabase/`) y cierra Docker
   Desktop. La carpeta `~/pokemart-local-test` se puede borrar o conservar
   para la próxima prueba.
7. **`npm audit fix`:** dime si lo corro. Las 2 alertas son solo de
   herramientas de desarrollo.
