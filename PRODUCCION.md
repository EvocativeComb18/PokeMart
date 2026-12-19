# Guía para poner la tienda en producción

Escrita el 2026-12-15 para Fernando; actualizada el 2026-12-17 (migraciones
0011 y 0012, marca y datos del negocio, pagos acreditados tarde, respaldos y
monitoreo). Hazla **en orden**, con calma y sin
saltarte pasos. Cada parte dice **qué hacer**, **cómo verificar** y **qué NO
hacer**.

Reglas de oro:
- **Producción y desarrollo nunca se mezclan.** Las llaves de producción van
  SOLO en Vercel (ambiente Production). Nunca en `.env.local`, nunca en el
  chat, nunca en git.
- **Nada de datos de prueba en producción:** ni productos `[EJEMPLO]` ni
  pedidos de prueba. La base de producción empieza vacía.
- **Antes de empezar:** todas las migraciones que vayas a correr deben estar
  revisadas, aplicadas y probadas en DESARROLLO (con sus scripts de pruebas).
  Al 2026-12-18: **0001 a 0012 sí** (además se probaron desde cero en una base
  local, igual que la 0013 y la 0014).
  - La **0013** (permisos explícitos) se corre en producción **solo si
    `pruebas/verificar-permisos.sql` da alguna FALLA** después de la 0012
    (ver 1.1).
  - La **0014** (envío gratis) está escrita y probada solo en la base local:
    se corre solo cuando Fernando la apruebe. Se aplica primero en desarrollo
    y después en producción.

---

## 0. Antes de empezar (lista de lo que necesitas)

- [ ] Cuenta de **Vercel** en plan **Pro** (el plan gratuito no es para uso
      comercial; además necesitas los registros y límites del plan Pro).
- [ ] El dominio **pokemart.com.mx** y acceso a su DNS (ver la sección 12:
      al tenerlo, solo se cambia `MARCA.dominio` y las variables de Vercel).
- [ ] Acceso a la cuenta **real** de Mercado Pago de Javi (con él presente o
      que él haga los pasos de credenciales).
- [ ] Cuenta de **Resend** con acceso al DNS del dominio.
- [ ] **Datos del negocio** de Javi llenos en `src/config/negocio.ts` y el
      dominio en `src/config/marca.ts`. Revisa con
      `npm run prelanzamiento`: debe decir "OK". **El build de producción
      FALLA** si queda algo `[PENDIENTE]` (script `prebuild`), así que esto
      es obligatorio antes del primer despliegue a producción.
- [ ] Revisión de `/terminos` y `/privacidad` por una persona abogada, y su
      visto bueno para quitar el "Borrador" y el `noindex`.
- [ ] Rama lista: los cambios revisados y fusionados a `main` (el merge lo
      haces tú).

---

## 1. Supabase: proyecto de producción

1. En https://supabase.com/dashboard → **New project**.
   - Nombre: `pokemart-produccion` (distinto al de desarrollo).
   - Región: la más cercana a México que ofrezca (anótala: va en el Aviso
     de privacidad).
   - Contraseña de la base: larga y aleatoria; guárdala en tu gestor de
     contraseñas. No la pegues en ningún lado más.
2. **Project Settings → API**: anota (en tu gestor de contraseñas):
   - la **URL** del proyecto;
   - la llave **publishable** (`sb_publishable_...`);
   - la llave **secret** (`sb_secret_...`). Esta es la más delicada.
3. **Authentication → Settings**:
   - desactiva el **registro público** (sign ups) si nadie más que Javi debe
     tener cuenta;
   - activa **Leaked password protection** (protección de contraseñas
     filtradas);
   - activa **MFA (TOTP)**.
4. **Al crear el proyecto, las mismas opciones que desarrollo** (la prueba
   desde cero del 2026-12-17/18 mostró que los permisos dependen de ellas):
   - **APAGADA** la opción de la API que expone automáticamente las tablas y
     funciones nuevas. Con ella encendida, una base nueva da a la API
     permisos sobre las secuencias de pedidos y deja `es_url_checkout_mp` e
     `is_admin` ejecutables por `service_role`; en desarrollo no.
   - Encendida la opción que **activa RLS sola en las tablas nuevas** (crea
     `rls_auto_enable` y `ensure_rls`). No es indispensable: todas las
     migraciones activan RLS a mano.
   Si no encuentras la opción, o quedó encendida, la **0013** corrige esos
   permisos (1.1). Al final, `pruebas/verificar-permisos.sql` debe dar
   **0 FALLA**.

### 1.1 Correr las migraciones 0001 a 0010 (y 0011, 0012 cuando estén aprobadas), EN ORDEN

En **SQL Editor → New query**, pega el archivo completo de cada migración
(desde `supabase/migrations/`), córrelo y verifica antes de pasar a la
siguiente. Si alguna da error, **detente** y no sigas.

| # | Archivo | Cómo verificar (pega la consulta en otra pestaña) | Debe salir |
|---|---|---|---|
| 0001 | `0001_admins.sql` | `select to_regclass('public.admins'), to_regprocedure('public.is_admin()');` | dos valores no vacíos |
| 0002 | `0002_productos.sql` | `select relrowsecurity from pg_class where oid = 'public.productos'::regclass;` | `true` |
| 0003 | `0003_pedidos.sql` | `select count(*) from pg_proc where proname in ('crear_pedido','confirmar_pago','liberar_pedidos_vencidos','cancelar_pedido_pendiente');` | `4` |
| 0004 | `0004_confirmar_pago_reversos.sql` | `select column_name from information_schema.columns where table_name='pedidos' and column_name='mp_orden_id';` | una fila |
| 0005 | `0005_checkout_url_y_correo.sql` | `select to_regprocedure('public.registrar_orden(uuid,text,text)');` | no vacío |
| 0006 | `0006_liberar_vencidos_orden_y_cron.sql` | `select jobname, schedule, active from cron.job;` | `liberar-pedidos-vencidos`, `*/5 * * * *`, `true` |
| 0007 | `0007_correo_pago_solo_pagados.sql` | `select pg_get_functiondef('public.reclamar_correo_pago(uuid)'::regprocedure) like '%not requiere_revision%';` | `true` |
| 0008 | `0008_admin_pedidos_fotos.sql` | `select id, public, file_size_limit from storage.buckets;` y `select count(*) from pg_policies where schemaname='storage' and policyname like 'productos_fotos_%';` | bucket `productos`, `true`, `5242880`; y `4` |
| 0009 | `0009_cancelar_pagado_y_contador.sql` | `select to_regprocedure('public.admin_cancelar_pedido_pagado(uuid,text)'), to_regprocedure('public.reclamar_correo_proceso(uuid)');` | dos valores no vacíos |
| 0010 | `0010_limite_por_ip.sql` | `select jobname from cron.job where jobname = 'limpiar-limites-peticiones';` y `select to_regclass('public.limites_peticiones');` | una fila; no vacío |
| 0011 | `0011_anonimizar_pedidos.sql` | `select plazo_conservacion_dias from public.ajustes_privacidad;` y `select jobname from cron.job where jobname = 'depurar-pedidos-antiguos';` | `null` (hasta que el abogado dé el plazo); una fila |
| 0012 | `0012_permisos_y_politicas.sql` | `select policyname, roles from pg_policies where tablename = 'productos' and cmd = 'SELECT';` | `productos_lectura_anon {anon}` y `productos_lectura_autenticado {authenticated}` |
| — | **Antes de la 0013:** corre `pruebas/verificar-permisos.sql` | — | si dice `RESUMEN: 0 FALLA`, **sáltate la 0013** |
| 0013 | `0013_permisos_explicitos.sql` (**SOLO si el paso anterior dio alguna FALLA**; pasa cuando el proyecto se creó con la exposición automática encendida) | `pruebas/verificar-permisos.sql` otra vez | `RESUMEN: 0 FALLA` |
| 0014 | `0014_envio_gratis.sql` (**solo cuando Fernando la apruebe** y ya esté aplicada y probada en desarrollo) | `select envio_gratis_desde_centavos from public.ajustes_tienda;` y `pruebas/verificar-permisos.sql` | `null` (sin envío gratis hasta que Javi dé el monto); `0 FALLA` |

Al final:
- `select tablename, rowsecurity from pg_tables where schemaname = 'public';`
  → **todas** con `rowsecurity = true`.
- **Advisors → Security**: revisa los avisos (no deben aparecer tablas sin
  RLS).
- **NO corras** los scripts de `supabase/pruebas/` en producción (usan
  productos de ejemplo). Se corren solo en desarrollo.
- **Verifica los permisos:** corre `pruebas/verificar-permisos.sql` (solo
  lee). La última fila debe decir **`RESUMEN: 0 FALLA`**. Cada FALLA dice qué
  permiso sobra o falta. Un AVISO de `productos_actualizar_updated_at` (función
  de disparador) no es un riesgo. Vuelve a correrlo después de CADA migración
  futura.
- **Compara el esquema con desarrollo:** corre `pruebas/comparar-esquema.sql`
  (solo lee) en producción y en desarrollo, y compara la última fila
  (`TOTAL`). Si es distinta, guarda las dos salidas y compáralas
  (`diff a.txt b.txt`) para ver qué cambió. Deben coincidir si las dos tienen
  las mismas migraciones. Si producción tiene una migración que desarrollo no
  (o al revés), primero empareja.
- **Plazo de conservación (0011):** se queda en `null` hasta que el abogado
  lo decida. Entonces:
  `update public.ajustes_privacidad set plazo_conservacion_dias = <días>;`
  y el MISMO número en `src/config/negocio.ts` (`plazoConservacionDatosDias`).

### 1.2 Usuario admin de Javi

1. **Authentication → Users → Add user → Create new user**: el correo de
   Javi y una contraseña larga. Marca **Auto Confirm User**.
2. Copia su **UID** y en SQL Editor:
   ```sql
   insert into public.admins (user_id) values ('UID-DE-JAVI');
   ```
3. Verifica: `select count(*) from public.admins;` → `1`.
4. **Verificación en dos pasos (obligatoria en producción).** Cuando el
   sitio esté arriba, Javi entra a `/login` con su contraseña y la tienda lo
   manda a `/cuenta/seguridad`: escanea el QR con Google Authenticator,
   1Password u otra app y escribe el código de 6 dígitos. **Hazlo tú con él
   el mismo día que se publique** (así nadie más que sepa la contraseña
   registra su propio teléfono antes). Recomendado: un segundo dispositivo de
   respaldo (botón "Agregar dispositivo de respaldo"; máximo 2). Desde ahí,
   cada inicio de sesión pide contraseña y código. Las **vistas previas** de
   Vercel también lo exigen (son públicas).
5. **Migración 0015** (`is_admin()` exige el código): aplícala **solo
   después** del paso 4 y con tu visto bueno. Antes, revisa (solo lee):
   ```sql
   select a.user_id,
          exists (select 1 from auth.mfa_factors f
                   where f.user_id = a.user_id and f.factor_type = 'totp'
                     and f.status = 'verified') as tiene_dispositivo
     from public.admins a;
   ```
   Todas las filas deben decir `true`. Si aplicas la 0015 antes, el panel le
   da 404 a Javi hasta que registre su dispositivo (no se pierde nada).
   Después: `supabase/pruebas/0015_prueba.sql` (9 OK) y
   `pruebas/verificar-permisos.sql` (0 FALLA).
6. **Si Javi pierde su teléfono:** Supabase → **Authentication → Users** →
   su usuario → sección de factores (MFA) → borra el dispositivo perdido.
   Javi vuelve a entrar con su contraseña y registra el nuevo en
   `/cuenta/seguridad`. Si tenía un dispositivo de respaldo, puede entrar con
   ese mientras tanto. Si además sospechas que alguien sabe su contraseña,
   cámbiala ahí mismo.

### 1.3 Storage

La 0008 ya creó el bucket `productos` y sus políticas. Verifica en
**Storage** que existe, que es **público** y que el límite es 5 MB. No subas
archivos a mano: se suben desde el panel.

---

## 2. Vercel

1. **Add New → Project** → importa el repositorio de GitHub → rama `main`.
2. Plan **Pro** en el equipo.
3. **Settings → Environment Variables**. Solo NOMBRES aquí; los valores los
   pegas tú en Vercel desde tu gestor de contraseñas:

| Variable | Production | Preview | Development (local) | Qué es |
|---|---|---|---|---|
| `NEXT_PUBLIC_SITE_URL` | `https://pokemart.com.mx` (EXACTO: el build de producción falla si no coincide con `MARCA.dominio`) | URL de la vista previa o vacío | `http://localhost:3000` (en `.env.local`) | URL pública del sitio |
| `NEXT_PUBLIC_SUPABASE_URL` | proyecto de **producción** | proyecto de **desarrollo** | desarrollo | URL de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable de **producción** | de desarrollo | de desarrollo | llave pública |
| `SUPABASE_SERVICE_ROLE_KEY` | secret de **producción** | de desarrollo | de desarrollo | llave secreta (solo servidor) |
| `MERCADOPAGO_ACCESS_TOKEN` | **cuenta real de Javi** | usuario vendedor de **prueba** | vendedor de prueba | access token |
| `MERCADOPAGO_WEBHOOK_SECRET` | clave del webhook de la **cuenta real** | la de la app de prueba | la de prueba | firma de avisos |
| `RESEND_API_KEY` | llave de Resend (con dominio verificado) | llave de prueba o vacío | la tuya de prueba | correo |
| `CORREO_REMITENTE` | `<Nombre de la tienda> <pedidos@pokemart.com.mx>` | igual o vacío | `<Nombre> <onboarding@resend.dev>` | remitente (el nombre visible igual al de `src/config/marca.ts`) |
| `CORREO_REDIRIGIR_A` | **VACÍO** (se ignora en producción) | tu correo | tu correo | solo pruebas |
| `LIMITE_IP_SECRETO` | valor aleatorio largo **nuevo** | otro valor | otro valor | HMAC de la IP |

   - `VERCEL` y `VERCEL_ENV` los pone Vercel solo; no los crees.
   - Para `LIMITE_IP_SECRETO`: en tu Mac, `openssl rand -hex 32` y pega el
     resultado (uno distinto por ambiente).
   - **Nunca** marques como "Production" una llave de desarrollo, ni al revés.
4. **Deploy**. Cuando termine, abre la URL de Vercel y revisa que cargue el
   inicio y el catálogo (vacío).

### 2.1 Dominio y DNS
1. **Settings → Domains → Add** → tu dominio.
2. Vercel te dice qué registros crear (normalmente un `A` para el dominio y
   un `CNAME` para `www`). Créalos en tu proveedor de DNS.
3. Espera a que Vercel marque el dominio como válido y con certificado
   (https).
4. Cambia `NEXT_PUBLIC_SITE_URL` (Production) al dominio con `https://` y
   **vuelve a desplegar**.
5. Verifica con la prueba de humo (sección 13):
   `sh pruebas/humo-produccion.sh https://pokemart.com.mx` → `0 FALLA(S)`.

---

## 3. Mercado Pago (producción, cuenta real de Javi)

1. Con la sesión de **Javi** en https://www.mercadopago.com.mx/developers →
   **Tus integraciones** → crear una aplicación ("PokeMart").
2. **Credenciales de producción** → copia el **Access Token** a Vercel
   (Production) como `MERCADOPAGO_ACCESS_TOKEN`. Nunca a `.env.local`.
3. **Webhooks → Configurar notificaciones** (modo productivo):
   - URL: `https://pokemart.com.mx/api/mercadopago/webhook`
   - Evento: **solo "Order (Mercado Pago)"**.
   - Guardar → **revelar la clave secreta** → a Vercel (Production) como
     `MERCADOPAGO_WEBHOOK_SECRET`.
4. Vuelve a desplegar en Vercel para que tome las variables.
5. **Nunca** uses estas credenciales en desarrollo ni en vistas previas.

---

## 4. Resend (correo)

1. Con `onboarding@resend.dev` **solo** se puede mandar al correo dueño de
   la cuenta de Resend: para clientes reales hace falta **dominio verificado**.
2. Resend → **Domains → Add domain** → `pokemart.com.mx`. Crea en tu DNS los
   registros que indique (DKIM, y el MX y el SPF de envío, que Resend pone en
   el subdominio `send`) y espera a que diga **Verified**. Si también usas
   Google Workspace, lee antes la sección 11 (cómo no duplicar el SPF).
3. En la configuración del dominio, **desactiva el seguimiento de clics y de
   aperturas** (en las pruebas vimos que Resend reescribía los enlaces con el
   id del pedido y agregaba un píxel).
4. **API Keys → Create** → con permiso solo de envío → a Vercel (Production)
   como `RESEND_API_KEY`.
5. `CORREO_REMITENTE` = `<Nombre de la tienda> <pedidos@pokemart.com.mx>` (del
   dominio verificado; el nombre como en `src/config/marca.ts`).
   `CORREO_REDIRIGIR_A` vacío.

---

## 5. Datos: catálogo real y limpieza de pruebas

- **Producción empieza vacía.** No copies datos de desarrollo.
- **Productos reales:** Javi entra a `/admin/productos` → **Nuevo producto**
  por cada artículo (empieza como Borrador), sube sus fotos (JPG, PNG, WebP
  o AVIF, hasta 4 MB) y lo marca **Publicado**. Revisa precio, idioma y
  piezas con Javi (los de `reales.ts` eran provisionales).
- **Limpieza (solo en DESARROLLO, si quieres dejarlo limpio):** los
  productos `[EJEMPLO]` y los pedidos de prueba **nunca existen en
  producción**. En desarrollo, para borrar pedidos de prueba hay que borrar
  primero sus eventos e items (por `on delete restrict`); pídeme el SQL
  revisado cuando lo quieras hacer.
- **Datos del negocio y textos legales:** los datos de Javi se llenan en
  `src/config/negocio.ts` (de ahí los leen `/terminos`, `/privacidad`,
  `/envios-y-devoluciones`, `/preguntas-frecuentes`, el pie y los correos).
  `npm run prelanzamiento` lista lo que falta, incluidos los `[PENDIENTE]`
  legales escritos en las páginas. Pásalos por una persona abogada y
  entonces quita el aviso de "Borrador" y el `noindex` (me lo pides y lo
  hago).

---

## 6. Pruebas finales con dinero real (monto bajo)

Con el sitio en el dominio real:

1. [ ] Crea un producto de prueba **barato** (por ejemplo $10 MXN) y
       publícalo; después lo despublicas.
2. [ ] Cómpralo tú con una tarjeta real.
   - Debe llegar a "¡Gracias!" y el correo de confirmación **a tu correo real**
     (no redirigido).
   - En Vercel → **Logs**: `[pagos] … confirmar_pago=pagado` una sola vez y
     `[webhook] firma=ok` (sin `firma_invalida`).
3. [ ] En el panel: marca el pedido como **enviado** con una guía de prueba
       → llega el correo "va en camino".
4. [ ] **Reembolso:** en el panel de Mercado Pago de Javi, reembolsa ese
       pago. El pedido debe pasar a "En revisión" (pago revertido). Resuélvelo
       con una nota.
5. [ ] Prueba **cancelar un pedido sin pagar** desde el carrito y
       **cancelar un pedido pagado** desde el panel (con su reembolso en
       Mercado Pago).
6. [ ] Prueba el **límite por IP**: 6 pedidos seguidos sin pagar desde la
       misma red, cada uno con **correo y teléfono distintos** (con el mismo
       correo salta antes el límite de 2 pedidos sin pagar) → el 6º debe
       decir "Demasiados intentos…". Cancélalos desde el carrito o deja que
       venzan.
7. [ ] Revisa que `/admin` sin sesión mande a `/login` y que un usuario sin
       rol admin vea 404.
8. [ ] Despublica el producto de prueba.

---

### 6.1 Qué pasa si un pago se acredita DESPUÉS de que el pedido venció

Decisión de Fernando (2026-12-17): `liberar_pedidos_vencidos` **no** espera a
los pagos en proceso. Un pedido sin pagar se cancela a los 30 minutos y sus
piezas vuelven al catálogo, aunque Mercado Pago siga revisando el pago. Si
ese pago se acredita después, `confirmar_pago` (versión de la 0008) hace
exactamente esto:

1. Revisa que el cobro esté aprobado, en MXN y por el total exacto (si no,
   el pedido va a revisión y nada más).
2. Intenta **volver a apartar TODAS** las piezas del pedido (todo o nada).
   No revisa si el producto sigue publicado.
3. **Si alcanzan:** el pedido pasa a `pagado` (en el registro:
   `confirmar_pago=pagado_tras_vencer`), sale el correo de pago y se envía
   como cualquier otro.
4. **Si falta alguna pieza:**
   - no se descuenta nada y el pedido sigue `cancelado`;
   - queda **En revisión** con el motivo `pagado_sin_stock` (registro:
     `confirmar_pago=pagado_sin_stock`);
   - no sale correo de pago.

**La tienda NO reembolsa sola.** En el caso 4, Javi:
1. ve el pedido en el panel, en "En revisión";
2. reembolsa el pago **a mano** en el panel de Mercado Pago;
3. avisa al cliente;
4. resuelve la revisión en el panel con una nota (por ejemplo, "Reembolsado
   en MP el 20/12").

---

## 7. Plan de reversa (si algo sale mal)

- **El sitio falla después de un despliegue:** Vercel → **Deployments** →
  elige el despliegue anterior que funcionaba → **Promote to Production**
  (instantáneo).
- **Pagos raros:** en Vercel, quita temporalmente `MERCADOPAGO_ACCESS_TOKEN`
  (Production) y vuelve a desplegar: el checkout dirá "No pudimos conectar
  con Mercado Pago" y nadie podrá pagar. Los pedidos y pagos ya hechos no se
  pierden.
- **Correos equivocados:** quita `RESEND_API_KEY` (Production) y vuelve a
  desplegar: el sitio deja de mandar correos y no los promete.
- **Una migración falló a la mitad:** cada migración va entre `begin` y
  `commit`: si dio error, no se aplicó nada. Corrige y vuelve a correrla.
  **Nunca** corras a mano un `drop` en producción sin revisarlo conmigo.
- **Respaldo de la base:** ver la sección 8. Antes de cada migración en
  producción, revisa en **Database → Backups** que haya uno reciente (plan
  Pro) o haz un respaldo manual.
- **Llave filtrada:** genera una nueva en su servicio (Supabase, Mercado
  Pago, Resend), cámbiala en Vercel, vuelve a desplegar y revoca la vieja.

---

## 8. Respaldos

Sin servicios nuevos: lo que da Supabase más un respaldo manual.

### 8.1 Qué incluye cada plan de Supabase

Datos consultados el 2026-12-17 en la documentación de Supabase. Los precios
y plazos cambian: **confírmalos** en supabase.com/pricing antes de decidir.

| Plan | Respaldos automáticos de la base |
|---|---|
| Free | **Ninguno descargable.** Hay que respaldar a mano. |
| Pro | Diarios; se pueden restaurar los de los **últimos 7 días**. |
| Team | Diarios, últimos **14 días**. |
| Enterprise | Diarios, hasta **30 días**. |
| PITR (complemento de pago, desde Pro) | Restaurar a **cualquier momento**, con precisión de segundos. Con respaldo diario se puede perder hasta un día de pedidos. |

- **Recomendación:** producción en **Pro** (respaldo diario de 7 días).
  Considera PITR cuando haya ventas diarias: perder un día de pedidos pagados
  es caro.
- **Las fotos NO van en el respaldo de la base:** la base solo guarda la
  lista de URLs; los archivos del bucket `productos` se respaldan aparte
  (8.2). Confírmalo en la documentación de Supabase (Database Backups).
- Restaurar un respaldo **reemplaza toda la base** (se pierde lo posterior al
  respaldo). Úsalo solo en una emergencia y con Javi enterado.

### 8.2 Respaldo manual (hazlo cada semana y antes de cada migración)

1. **Base (estructura y datos)**, desde tu Mac. Necesita la Supabase CLI
   (se instala aparte: **avísame y lo vemos juntos**; no está instalada) y la
   contraseña de la base de producción:
   ```
   supabase db dump --db-url "<cadena de conexión de producción>" -f esquema.sql
   supabase db dump --db-url "<cadena de conexión de producción>" --data-only -f datos.sql
   ```
   La cadena de conexión está en Supabase → **Connect**. No la pegues en
   ningún chat ni archivo del repositorio.
2. **Fotos:** en Supabase → **Storage → productos**, descarga los archivos
   (son pocos), o pídeme un script de solo lectura cuando haya muchos.
3. **Dónde guardarlo:** **contiene datos personales de clientes** (nombres,
   correos, teléfonos y direcciones):
   - en un disco o una carpeta **cifrada** (por ejemplo, una imagen de disco
     cifrada de macOS), y una copia fuera de la Mac;
   - **nunca** en git, en correos ni en servicios sin cifrar;
   - borra los respaldos viejos según el plazo de conservación del Aviso de
     privacidad.
4. **Prueba de restauración (una vez, antes de lanzar):** restaura el
   respaldo en un proyecto TEMPORAL de Supabase (no en producción ni en
   desarrollo), corre `pruebas/comparar-esquema.sql` y revisa que estén los
   productos. Después borra el proyecto temporal.

---

## 9. Qué vigilar después del lanzamiento

Sin servicios nuevos: Mercado Pago, Vercel, Resend, Supabase y el panel. Los
registros NUNCA llevan datos personales (solo códigos e ids), así que se
pueden revisar con tranquilidad.

### 9.1 Cada día (5 minutos)

1. **Panel `/admin`** (contadores):
   - **En revisión:** cada uno tiene una explicación de qué hacer
     (`pagado_sin_stock`, `monto_distinto`, `pago_duplicado`,
     `pago_revertido`). Que no se queden ahí más de 1 a 2 días.
   - **Por enviar:** pedidos `pagado` con el pago aprobado. Si alguno lleva
     más de lo prometido en `tiempoDespacho`, envíalo o avisa al cliente.
   - **Pendientes de pago:** deben desaparecer solos en 30 minutos (pg_cron).
     Si se acumulan pedidos viejos, falla la tarea de liberar (ver 9.3).
2. **Mercado Pago → Tus integraciones → Webhooks → historial de
   notificaciones:** todas deben responder **200**.
   - **401:** firma inválida (la clave secreta de Vercel no es la del panel
     de Mercado Pago).
   - **500:** el servidor no pudo procesar; se reintenta solo.
   - Si hay muchas fallas: revisa Vercel (9.2).
3. **Resend → Emails / Logs:** que no haya correos **bounced** ni
   **failed**. Un correo rebotado suele ser un correo mal escrito por el
   cliente: contáctalo por teléfono desde el detalle del pedido.

### 9.2 Registros de Vercel (Project → Logs)

Filtra por estos textos (la búsqueda es por texto):

| Busca | Qué significa | Qué hacer |
|---|---|---|
| `firma_invalida` | Llegó un aviso con firma que no coincide. | Uno aislado puede ser basura de internet. Muchos seguidos: revisa `MERCADOPAGO_WEBHOOK_SECRET`. |
| `webhook/sin_secreto` | Falta `MERCADOPAGO_WEBHOOK_SECRET`. | Agrégalo en Vercel y vuelve a desplegar. |
| `webhook/procesar` | No se pudo procesar un aviso (Mercado Pago lo reintenta). | Si se repite con el mismo `orden=`, revisa ese pedido. |
| `confirmar_pago=pagado_sin_stock` | Pago acreditado sin piezas (6.1). | Reembolso a mano en Mercado Pago y resolver la revisión. |
| `confirmar_pago=monto_distinto` | Monto o moneda distintos. | Revisar el pedido en el panel. |
| `mercadopago/crear_orden` | No se pudo crear la orden de pago. | Revisa el token; si el cliente no pudo pagar, el pedido se libera solo. |
| `correo/` y `correo/resend` | Un correo no salió (se reintenta en la siguiente consulta del pedido). | Si se repite: revisa `RESEND_API_KEY`, el dominio verificado y Resend. |
| `limite_ip/cerrado` | El límite por IP falló y **el checkout o el login se cerraron**. | Urgente: revisa `LIMITE_IP_SECRETO` y la función `rate_limit_check`. |
| `limite_ip/abierto` | El límite por IP falló y se dejó pasar. | Revisa lo mismo; no bloquea ventas. |
| `limite_ip ` con `reintentar_en` | Alguien superó el límite (normal de vez en cuando). | Muchos de la misma `clave=`: posible abuso. |
| `pedidos/liberar_vencidos` | Falló la liberación desde la tienda. | Revisa también pg_cron (9.3). |
| `codigo=` en general | Cualquier error de la base o de un servicio. | Anota hora y contexto y pásamelos. |

Los registros de Vercel **duran poco** (según el plan, del orden de un día en
Pro; confírmalo en su página de precios). Si ves algo raro, copia las líneas
el mismo día.

### 9.3 Supabase (cada semana)

En **SQL Editor**, solo lectura:

```sql
-- Tareas programadas que fallaron en los últimos 7 días (liberar pedidos,
-- limpiar límites y, con la 0011, depurar datos).
select j.jobname, d.status, d.start_time, left(d.return_message, 120) as mensaje
from cron.job_run_details d join cron.job j on j.jobid = d.jobid
where d.status <> 'succeeded' and d.start_time > now() - interval '7 days'
order by d.start_time desc;

-- Pagados sin enviar desde hace más de 3 días (sin datos personales).
select numero, pagado_en from public.pedidos
where estado = 'pagado' and not requiere_revision and mp_estado = 'approved'
  and pagado_en < now() - interval '3 days'
order by pagado_en;

-- Pagados cuyo correo de confirmación no salió (más de 1 hora).
select numero, pagado_en from public.pedidos
where estado in ('pagado', 'enviado') and correo_pago_enviado_en is null
  and not requiere_revision and pagado_en < now() - interval '1 hour';

-- Pedidos en revisión y su motivo.
select numero, motivo_revision, actualizado_en from public.pedidos
where requiere_revision order by actualizado_en;
```

Además, en **Advisors → Security y Performance**, que no aparezcan avisos
nuevos, y en **Reports**, el uso de la base y del almacenamiento contra el
límite del plan.

---

## 10. Si un cliente pide borrar sus datos (anonimizar un pedido)

Todavía no hay botón en el panel (decisión 2026-12-18). Se hace en Supabase →
**SQL Editor**, con cuidado:

- `anonimizar_pedido()` **no** funciona desde el SQL Editor, porque exige la
  sesión de un admin.
- `pedido_anonimizar_datos(<id>, null)` funciona, pero **se salta todas las
  revisiones** (estado, revisión abierta y tiempo). Además deja el evento con
  el texto "depuración automática por plazo". Por eso primero hay que
  revisar el pedido.

Pasos (reemplaza `1234` por el número del pedido):

```sql
-- 1. Revisa el pedido (no cambia nada).
select numero, estado, requiere_revision, anonimizado_en, enviado_en, cancelado_en, mp_orden_id
from public.pedidos where numero = 1234;
```

Solo sigue si se cumplen las cuatro condiciones:
- `anonimizado_en` está vacío;
- `requiere_revision` es `false`;
- `estado` es `enviado` (con `enviado_en` de hace más de 1 día) o `cancelado`;
- si es `cancelado` y tiene `mp_orden_id`, `cancelado_en` es de hace más de
  30 días (un pago tardío lo volvería pagado y se necesitaría la dirección).

```sql
-- 2. Anonimiza ESE pedido (borra nombre, correo, teléfono, dirección y guía).
--    Las mismas condiciones van en el WHERE: si no se cumplen, no hace nada.
select public.pedido_anonimizar_datos(id, null) from public.pedidos
where numero = 1234 and anonimizado_en is null and not requiere_revision
  and ((estado = 'enviado' and enviado_en < now() - interval '1 day' and correo_envio_reclamado_en is null)
    or (estado = 'cancelado' and (mp_orden_id is null or cancelado_en < now() - interval '30 days')));

-- 3. Comprueba.
select numero, nombre, email, anonimizado_en from public.pedidos where numero = 1234;
```

Si el cliente tiene **varios pedidos**, repite los pasos con cada uno.
Recuerda que **Mercado Pago y Resend** guardan sus propias copias del correo:
la solicitud a ellos se hace aparte. Si las solicitudes se vuelven
frecuentes (lo dirá el abogado), se agrega el botón al panel.

---

## 11. Correo del dominio con Google Workspace (contacto@ y pedidos@)

Para que `contacto@pokemart.com.mx` (el reply_to de los correos y el contacto
de la tienda) reciba correo de verdad. Los valores exactos los da cada panel:
**cópialos de ahí**, no de esta guía.

1. **Google Workspace:** crea la cuenta con el dominio `pokemart.com.mx`.
   Usuario principal: `contacto@pokemart.com.mx`.
2. **MX** (recibir correo), en el DNS del dominio raíz: el registro que pida
   Google. Hoy suele ser uno solo, `smtp.google.com` con prioridad 1. **Borra
   cualquier MX anterior del dominio raíz** (por ejemplo, el del proveedor
   del dominio).
3. **SPF: UN solo registro TXT `v=spf1 …` por nombre.** Dos registros SPF en
   el mismo nombre hacen que fallen los dos.
   - **Dominio raíz** (`pokemart.com.mx`):
     `v=spf1 include:_spf.google.com ~all`
   - **Resend no necesita** estar en ese registro: su SPF va en el
     **subdominio de envío** (`send.pokemart.com.mx`, el que te muestra
     Resend), que es otro nombre. Así no se duplica.
   - **Solo si** algún día un servicio exige estar en el SPF del dominio
     raíz, **se agrega a ese mismo registro**, nunca en uno nuevo. Por
     ejemplo: `v=spf1 include:_spf.google.com include:<lo-que-pida> ~all`.
4. **DKIM de Google:** en la Consola de administración → **Aplicaciones →
   Google Workspace → Gmail → Autenticar correo** → generar la clave → crear
   el TXT `google._domainkey` → volver y pulsar **Iniciar autenticación**.
   El DKIM de Resend es otro registro (`resend._domainkey`): conviven sin
   problema.
5. **DMARC:** un TXT en `_dmarc.pokemart.com.mx`. Empieza solo vigilando:
   `v=DMARC1; p=none; rua=mailto:contacto@pokemart.com.mx`.
   Después de 2 a 4 semanas sin problemas en los reportes, súbelo a
   `p=quarantine`.
6. **Alias `pedidos@`:** Consola de administración → Usuarios →
   `contacto@` → **Agregar direcciones alternativas** → `pedidos`.
   - Así las respuestas o rebotes que lleguen a `pedidos@pokemart.com.mx` (el
     remitente de Resend: `CORREO_REMITENTE`) también caen en el buzón de
     `contacto@`.
   - Los correos de pedido ya mandan `reply_to: contacto@pokemart.com.mx`
     (`src/lib/correo/resend.ts`).
7. **Comprueba:**
   - manda un correo de prueba a `contacto@` y a `pedidos@` desde otra
     cuenta;
   - en el correo de un pedido de prueba, Gmail → **Mostrar original**: SPF,
     DKIM y DMARC deben decir **PASS**.

---

## 12. Dominio: qué cambiar el día que esté listo

En el código, el dominio vive en **un solo valor**: `MARCA.dominio` en
`src/config/marca.ts`. Hoy está en `null`.

**Las URLs no salen de ahí.** Salen de `NEXT_PUBLIC_SITE_URL`, una por
ambiente, y la usan:
- las URLs de regreso de Mercado Pago;
- `metadataBase` y Open Graph;
- robots.txt y sitemap.xml;
- los enlaces de los correos;
- el 404 de productos en el proxy.

`MARCA.dominio` solo sirve para que el build de producción compruebe que
`NEXT_PUBLIC_SITE_URL` sea exactamente `https://<dominio>`. Si no coinciden,
el build falla y lo dice.

**Lista completa de lugares:**

| Dónde | Qué poner | Quién |
|---|---|---|
| `src/config/marca.ts` → `dominio` | `"pokemart.com.mx"` (sin https ni barra) | commit |
| Vercel → Production → `NEXT_PUBLIC_SITE_URL` | `https://pokemart.com.mx` | Fernando |
| Vercel → Production → `CORREO_REMITENTE` | `PokeMart <pedidos@pokemart.com.mx>` | Fernando |
| Vercel → Settings → Domains | `pokemart.com.mx` y `www` (que redirija al principal) | Fernando |
| Mercado Pago → Webhooks (modo productivo) | `https://pokemart.com.mx/api/mercadopago/webhook` | con Javi |
| Supabase (producción) → Authentication → URL Configuration | Site URL `https://pokemart.com.mx` y Redirect URL `https://pokemart.com.mx/**` | Fernando |
| Resend → Domains | `pokemart.com.mx` verificado (sección 4) | Fernando |
| Google Workspace | sección 11 | Fernando |
| `src/config/negocio.ts` → `correoContacto` | ya es `contacto@pokemart.com.mx` | listo |

Después: vuelve a desplegar y corre la prueba de humo (sección 13).

---

## 13. Prueba de humo (solo lectura) después de cada despliegue

```
sh pruebas/humo-produccion.sh https://pokemart.com.mx
```

**Qué revisa:**
- `/` y `/catalogo` responden 200;
- robots.txt y sitemap.xml existen, sin rutas privadas;
- cabeceras de seguridad: HSTS en https, CSP, nosniff, protección contra
  iframes y sin X-Powered-By;
- `/admin` sin sesión no responde 200 (redirige a `/login` o da 404);
- el webhook sin firma responde 401 o 400, nunca 200 ni 500;
- subir fotos sin sesión responde 401, 403 o 404;
- `/checkout/resultado` con un pedido inventado no muestra datos.

**Lo que no hace:** no compra, no escribe nada y no imprime cuerpos de
respuesta: solo la ruta, el código y OK o FALLA. Termina con
`Resultado: N FALLA(S)` y sale con código 1 si hay alguna.

- **Si el webhook da 500:** falta `MERCADOPAGO_WEBHOOK_SECRET` en Vercel.
- **Si falla HSTS:** revisa que la URL sea https y que el despliegue sea de
  producción.

---

## 14. Cómo hacer el merge a main (paso a paso, para principiantes)

Al 2026-12-18, `paso7-admin` ya contiene todo `main` y `paso6-experiencia`,
y `main` no tiene commits propios: el merge es directo, sin conflictos. Aun
así, sigue los pasos.

**Recomendado: con un Pull Request en GitHub** (queda registro y puedes
revisar los cambios antes):

1. **Antes:** en tu Mac, en la carpeta del proyecto, revisa que todo pase:
   ```
   git checkout paso7-admin
   git pull
   sh pruebas/todas.sh && npm run lint && npm run typecheck && npm run build
   ```
2. Comprueba que `paso6-experiencia` quedó incluida (debe decir "incluida"):
   ```
   git fetch origin
   git merge-base --is-ancestor origin/paso6-experiencia origin/paso7-admin && echo incluida || echo "NO incluida"
   ```
3. En GitHub, en el repositorio → **Pull requests → New pull request** →
   *base*: `main`, *compare*: `paso7-admin` → **Create pull request**. Revisa
   la pestaña **Files changed**.
4. **Merge pull request** → elige **Create a merge commit**, para conservar
   la historia de los pasos y los tags → **Confirm merge**.
5. En tu Mac:
   ```
   git checkout main
   git pull
   git log --oneline -3
   ```
   Debe aparecer el merge o el último commit de `paso7-admin`.
6. Vercel despliega `main` a producción **solo si ya conectaste el proyecto**.
   Antes del primer despliegue real, completa las secciones 1 a 5.

**Si GitHub dice que hay conflictos** (alguien cambió `main` mientras
tanto):
- **no** uses "Resolve conflicts" en la página si no estás seguro;
- en tu Mac:
  ```
  git checkout paso7-admin
  git pull
  git merge origin/main
  ```
  Git marca los archivos en conflicto con `<<<<<<<` y `>>>>>>>`;
- **para con eso y pídeme ayuda:** dime qué archivos salieron. No borres
  nada a ciegas;
- después de resolver: `git add` los archivos, `git commit`, vuelve a correr
  las pruebas del paso 1, haz `git push` y el Pull Request se actualiza solo.

**Nunca uses** `git push --force` (puede borrar commits del servidor) ni
"Squash and merge" (junta los 50+ commits de los pasos en uno solo dentro de
`main` y se pierde el detalle de la historia; los tags no se borran, pero
apuntarían a commits que no quedan en la historia de `main`).

