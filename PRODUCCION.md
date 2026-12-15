# Guía para poner PokeMart en producción

Escrita el 2026-12-15 para Fernando. Hazla **en orden**, con calma y sin
saltarte pasos. Cada parte dice **qué hacer**, **cómo verificar** y **qué NO
hacer**.

Reglas de oro:
- **Producción y desarrollo nunca se mezclan.** Las llaves de producción van
  SOLO en Vercel (ambiente Production). Nunca en `.env.local`, nunca en el
  chat, nunca en git.
- **Nada de datos de prueba en producción:** ni productos `[EJEMPLO]` ni
  pedidos de prueba. La base de producción empieza vacía.
- **Antes de empezar:** las migraciones 0009 y 0010 deben estar revisadas y
  aplicadas y probadas en DESARROLLO (con sus scripts de pruebas). Si no,
  detente aquí.

---

## 0. Antes de empezar (lista de lo que necesitas)

- [ ] Cuenta de **Vercel** en plan **Pro** (el plan gratuito no es para uso
      comercial; además necesitas los registros y límites del plan Pro).
- [ ] Un **dominio** propio (por ejemplo `pokemart.mx`) y acceso a su DNS.
- [ ] Acceso a la cuenta **real** de Mercado Pago de Javi (con él presente o
      que él haga los pasos de credenciales).
- [ ] Cuenta de **Resend** con acceso al DNS del dominio.
- [ ] Datos legales de Javi para `/terminos` y `/privacidad` (todos los
      `[PENDIENTE: ...]`) y la revisión de una persona abogada.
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

### 1.1 Correr las migraciones 0001 a 0010, EN ORDEN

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

Al final:
- `select tablename, rowsecurity from pg_tables where schemaname = 'public';`
  → **todas** con `rowsecurity = true`.
- **Advisors → Security**: revisa los avisos (no deben aparecer tablas sin
  RLS).
- **NO corras** los scripts de `supabase/pruebas/` en producción (usan
  productos de ejemplo). Se corren solo en desarrollo.

### 1.2 Usuario admin de Javi

1. **Authentication → Users → Add user → Create new user**: el correo de
   Javi y una contraseña larga. Marca **Auto Confirm User**.
2. Copia su **UID** y en SQL Editor:
   ```sql
   insert into public.admins (user_id) values ('UID-DE-JAVI');
   ```
3. Verifica: `select count(*) from public.admins;` → `1`.
4. Cuando el sitio esté arriba, Javi entra a `/login` y configura **MFA**.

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
| `NEXT_PUBLIC_SITE_URL` | `https://tudominio` | URL de la vista previa o vacío | `http://localhost:3000` (en `.env.local`) | URL pública del sitio |
| `NEXT_PUBLIC_SUPABASE_URL` | proyecto de **producción** | proyecto de **desarrollo** | desarrollo | URL de Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable de **producción** | de desarrollo | de desarrollo | llave pública |
| `SUPABASE_SERVICE_ROLE_KEY` | secret de **producción** | de desarrollo | de desarrollo | llave secreta (solo servidor) |
| `MERCADOPAGO_ACCESS_TOKEN` | **cuenta real de Javi** | usuario vendedor de **prueba** | vendedor de prueba | access token |
| `MERCADOPAGO_WEBHOOK_SECRET` | clave del webhook de la **cuenta real** | la de la app de prueba | la de prueba | firma de avisos |
| `RESEND_API_KEY` | llave de Resend (con dominio verificado) | llave de prueba o vacío | la tuya de prueba | correo |
| `CORREO_REMITENTE` | `PokeMart <pedidos@tudominio>` | igual o vacío | `PokeMart <onboarding@resend.dev>` | remitente |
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
5. Verifica: `https://tudominio/robots.txt` y `https://tudominio/sitemap.xml`
   responden; en las cabeceras debe salir `Strict-Transport-Security`.

---

## 3. Mercado Pago (producción, cuenta real de Javi)

1. Con la sesión de **Javi** en https://www.mercadopago.com.mx/developers →
   **Tus integraciones** → crear una aplicación ("PokeMart").
2. **Credenciales de producción** → copia el **Access Token** a Vercel
   (Production) como `MERCADOPAGO_ACCESS_TOKEN`. Nunca a `.env.local`.
3. **Webhooks → Configurar notificaciones** (modo productivo):
   - URL: `https://tudominio/api/mercadopago/webhook`
   - Evento: **solo "Order (Mercado Pago)"**.
   - Guardar → **revelar la clave secreta** → a Vercel (Production) como
     `MERCADOPAGO_WEBHOOK_SECRET`.
4. Vuelve a desplegar en Vercel para que tome las variables.
5. **Nunca** uses estas credenciales en desarrollo ni en vistas previas.

---

## 4. Resend (correo)

1. Con `onboarding@resend.dev` **solo** se puede mandar al correo dueño de
   la cuenta de Resend: para clientes reales hace falta **dominio verificado**.
2. Resend → **Domains → Add domain** → `tudominio` (o un subdominio como
   `correo.tudominio`). Crea en tu DNS los registros que indique (SPF, DKIM y
   el de retorno) y espera a que diga **Verified**.
3. En la configuración del dominio, **desactiva el seguimiento de clics y de
   aperturas** (en las pruebas vimos que Resend reescribía los enlaces con el
   id del pedido y agregaba un píxel).
4. **API Keys → Create** → con permiso solo de envío → a Vercel (Production)
   como `RESEND_API_KEY`.
5. `CORREO_REMITENTE` = `PokeMart <pedidos@tudominio>` (del dominio
   verificado). `CORREO_REDIRIGIR_A` vacío.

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
- **Textos legales:** completa los `[PENDIENTE: ...]` de `/terminos` y
  `/privacidad`, pásalos por una persona abogada, y entonces quita el aviso
  de "Borrador" y el `noindex` (me lo pides y lo hago).

---

## 6. Pruebas finales con dinero real (monto bajo)

Con el sitio en el dominio real:

1. [ ] Crea un producto de prueba **barato** (por ejemplo $10 MXN) y
       publícalo; después lo despublicas.
2. [ ] Cómpralo tú con una tarjeta real.
   - Debe llegar a "¡Gracias!" y el correo de confirmación **a tu correo real**
     (no redirigido).
   - En Vercel → **Logs**: `[pagos] … confirmar_pago=pagado` una sola vez y
     `[webhook] firma=…` (sin `firma_invalida`).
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
- **Respaldo de la base:** con el proyecto de Supabase en plan **Pro** hay
  respaldos diarios (en el plan gratuito no): se recomienda Pro para
  producción. Antes de cada migración en producción, revisa en
  **Database → Backups** que haya uno reciente.
- **Llave filtrada:** genera una nueva en su servicio (Supabase, Mercado
  Pago, Resend), cámbiala en Vercel, vuelve a desplegar y revoca la vieja.
