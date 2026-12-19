# Informe: verificación en dos pasos del panel (MFA), 2026-12-18

- **Rama:** `paso7-admin`. Tag nuevo `paso7-mfa` (el `paso7-final` no se movió).
- Sin merge a main, sin producción, sin leer `.env.local`.
- **Ninguna migración aplicada en desarrollo** (dev sigue hasta la 0012). La 0015 se probó solo en Docker.

## Qué cambia para Javi

1. Pone su correo y contraseña en `/login`, como siempre.
2. **La primera vez en producción** la tienda lo manda a `/cuenta/seguridad`: escanea un QR con Google Authenticator (o 1Password) y escribe el código de 6 dígitos que le muestra la app. Puede registrar un segundo dispositivo de respaldo.
3. **Desde entonces**, después de la contraseña aparece "Código de verificación": escribe los 6 dígitos de su app y entra al panel.
4. Si pierde el teléfono: tú borras su dispositivo en Supabase (Authentication → Users) y él registra otro (PRODUCCION.md §1.2, paso 6).

## Qué se hizo

| Pieza | Detalle |
|---|---|
| Núcleo | `src/lib/admin/mfa.ts`: decide (`ok` / `requiere_codigo` / `requiere_registro` / `error`), revisa el código (6 dígitos, con espacios permitidos), registra y confirma dispositivos (máximo 2; el segundo solo con la sesión ya verificada). Mensajes fijos; nunca registra el código, la clave ni el error de Supabase. Límite por IP con la cubeta `login`. |
| Guarda | `comprobarAdmin` revisa el nivel de la sesión **antes** de `is_admin()`. `requireAdmin` (páginas) redirige a `/cuenta/codigo` o `/cuenta/seguridad`; `verificarAdmin` (acciones y subida de fotos) responde "No autorizado". Si no se puede leer el nivel: no entra. |
| Cuándo se exige | Con dispositivo registrado: **siempre** se pide el código. Sin dispositivo: obligatorio en Vercel (producción y vistas previas, que son públicas) o con `ADMIN_EXIGIR_MFA=1`; en tu Mac (`npm run dev`) se entra como antes. |
| Páginas | `/cuenta/codigo` y `/cuenta/seguridad` (fuera de `/admin`, solo piden sesión). El login manda al código con `?next=` revisado. Enlace "Seguridad" en el menú del panel. Proxy: `/cuenta` sin sesión → `/login`. Robots: no se indexa. |
| Base (0015) | `is_admin()` exige además `aal = 'aal2'` en el token. **Escrita y probada solo en Docker; NO aplicada en dev.** Aplicarla solo después de que Javi (y tú, si eres admin) registren su dispositivo; la migración avisa con WARNING si falta. |

## Resultados

- **Base local desde cero (0001–0015):** 167 pruebas SQL OK (0015: 9/9) y `verificar-permisos.sql` 0 FALLA, 0 AVISO.
- **Pruebas locales:** 403 en 15 archivos (nuevo `prueba-mfa.ts`, 67). Lint, typecheck y build OK.
- **`next start` local:** `/cuenta/seguridad`, `/cuenta/codigo` y `/admin` sin sesión → 307 a `/login`; prueba de humo 0 FALLA.
- **Sin probar:** el flujo con Supabase real (QR, código, subir a aal2). Pasos abajo.

## Revisión independiente

Sin hallazgos altos: confirmó que todas las páginas de `/admin` usan `requireAdmin`, las 8 Server Actions y la subida de fotos usan `verificarAdmin`, `next` no permite redirigir a otro sitio, nadie puede confirmar el dispositivo de otra cuenta, y la 0015 no afecta pg_cron, el webhook ni los pagos.

| Hallazgo | Qué hice |
|---|---|
| **Media:** "la cuenta tiene dispositivo" se leía de la cookie, que guarda una copia del usuario sin firma; editándola, alguien con la contraseña podía saltarse el código en local o en vistas previas (no en producción). | **Corregido:** ahora sale de los factores que devuelve `getUser()` (lo confirma el servidor de Auth), en la guarda, el login y la página del código. Pruebas nuevas con "cookie editada". |
| **Media:** bucle entre `/cuenta/codigo` y `/cuenta/seguridad` con una sesión vieja en otro navegador. | **Corregido** con lo mismo. |
| **Baja:** las vistas previas de Vercel no exigían MFA. | **Corregido:** se exige también con `VERCEL_ENV=preview`. |
| **Baja:** con la 0015 en dev, un admin sin dispositivo veía 404. | **Corregido:** lo manda a registrar su dispositivo. |
| **Baja:** el primer registro solo pide la contraseña (normal del alta inicial). | **Documentado:** registrar el dispositivo de Javi (y el tuyo) en cuanto se publique, antes de anunciar la tienda (PRODUCCION.md §1.2). |
| **Baja:** después del código siempre se cae en `/admin` (no en la página pedida). | Sin cambio (solo comodidad). |
| **Info:** la cubeta `login` se comparte entre contraseña y código; Supabase tiene además su propio límite. | Sin cambio. |

## Cómo probarlo en desarrollo (tú)

1. Reinicia `npm run dev` y entra a `/login` → panel → **Seguridad** → "Registrar mi teléfono" → escanea el QR → escribe el código → "Listo". (Si quieres ver exactamente lo que verá Javi en producción, agrega `ADMIN_EXIGIR_MFA=1` a tu `.env.local` antes de reiniciar: sin dispositivo te manda directo a esa pantalla.)
2. Revisa que en la lista diga "Dispositivos registrados (1 de 2)".
3. Cierra sesión y vuelve a entrar: después de la contraseña te pide el código.
4. (Opcional) "Agregar dispositivo de respaldo".
5. Cuando funcione, avísame y aplicamos la 0015 en dev (solo con tu confirmación).

---

# Informe: bloque final antes de producción (2026-12-18)

- **Rama:** `paso7-admin`. Tag `paso7-final`, con push de la rama y del tag.
- Sin merge a main, sin producción, sin compras.
- Sin `login`, `link` ni nada en la nube.
- No leí `.env.local`.
- **Desarrollo:** solo lectura en este bloque.

Informe anterior: `git show 0e9c3ad:INFORME-ADMIN.md`.

## Resultado de cada punto

### 1. Listo para producción (revisión del código)

| Punto | Resultado |
|---|---|
| **a) `next.config.ts`** | **Sin nada fijo.** Los `remotePatterns` y el `img-src` de la CSP salen de `NEXT_PUBLIC_SUPABASE_URL`; `connect-src` es solo `'self'`. Prueba nueva `pruebas/produccion/prueba-config.ts` (8): con dos proyectos inventados cada uno ve solo el suyo, y sin la variable no hay ninguno. HSTS solo en producción; `allowedDevOrigins` solo en desarrollo. |
| **b) Valores de desarrollo** | **Nada en `src/` ni en la configuración:** ni `localhost`/`127.0.0.1`, ni el ref del proyecto de desarrollo (no aparece en ningún archivo del repo). `[EJEMPLO]` solo está en `src/lib/catalogo/ejemplo.ts`. Ese archivo no se sirve: la fuente del catálogo es `supabase`, y un candado lanza error si alguien la cambia a `local` en producción. Las fotos de desarrollo guardadas con la URL del proyecto de desarrollo no pasarían a producción, porque la base empieza vacía. Y si alguien copiara productos, esas fotos se rechazarían (mostrarían el dibujo de respaldo) por no ser del proyecto de `NEXT_PUBLIC_SUPABASE_URL`. |
| **c) `NEXT_PUBLIC_SITE_URL`** | **Corregido.** Ya era la única fuente para las `back_urls` de Mercado Pago, los enlaces de los correos y el 404 del proxy. En cambio, `metadataBase`, robots y sitemap caían **en silencio** en `https://<marca.dominio>` si faltaba la variable. Ahora las URLs salen **solo** de `NEXT_PUBLIC_SITE_URL`. `marca.dominio` se usa en un solo lugar, el build de producción, que exige que coincidan y que el correo de contacto sea de ese dominio; si no, falla y lo dice. |
| **d) Build de producción en una copia** | **Demostrado** en una copia temporal (con clones de APFS; `.env.local` enlazado, no copiado; borrada al terminar). **A)** `VERCEL_ENV=production npm run build` sale con **1**: "FALTAN 29 DATOS [PENDIENTE]… Build DETENIDO". **B)** Con datos de prueba rellenos **solo en la copia** y `NEXT_PUBLIC_SITE_URL=https://pokemart.com.mx`, sale con **0** ("[prelanzamiento] OK", compila y genera 25 páginas). **C)** Con otra URL (`https://otra-cosa.vercel.app`), falla con "NEXT_PUBLIC_SITE_URL debe ser https://pokemart.com.mx". En el camino encontré un falso positivo (el propio componente `<Pendiente>` de `legal.tsx`) y lo corregí; hoy hay **28** pendientes. |
| **e) MFA** | Al cierre de este bloque no había. **Implementado después el mismo día** (sección "verificación en dos pasos" al inicio de este informe). |

**Plan propuesto para MFA (aprobado e implementado el 2026-12-18; ver arriba):**
1. Supabase → Authentication → activar MFA con TOTP (ya está en la sección 1 de PRODUCCION.md).
2. Página `/admin/seguridad`, para un admin que ya inició sesión: "Activar verificación en dos pasos". Usa `supabase.auth.mfa.enroll` (muestra un QR para Google Authenticator o 1Password), luego `challenge` y `verify`. Conviene registrar **dos** dispositivos: el teléfono de Javi y uno de respaldo.
3. Después de la contraseña, si el usuario ya tiene un factor y su sesión está en nivel `aal1`, ir a `/login/codigo` para escribir el código de 6 dígitos. Al verificarlo, la sesión sube a `aal2`.
4. `comprobarAdmin` (usado por `requireAdmin` y `verificarAdmin`) exigiría `aal2` en producción con `getAuthenticatorAssuranceLevel()`. Un admin con sesión `aal1` iría a `/login/codigo`, o a `/admin/seguridad` si todavía no activa el factor.
5. Defensa en la base (una migración nueva): que `is_admin()` exija además `auth.jwt()->>'aal' = 'aal2'`. Así, aunque el código fallara, la base no deja actuar a una sesión sin segundo factor.
6. **Si Javi pierde el teléfono:** tú quitas su factor en Supabase → Authentication → Users, y él lo registra otra vez.
7. **Pruebas:** guardas con sesiones falsas `aal1` y `aal2`, y pruebas SQL de `is_admin` con claims de los dos niveles.

### 2. reply_to

- **Dónde está:** en un solo lugar, `src/lib/correo/resend.ts`, que usan los tres correos de pedido.
- **Cuándo se manda:** `reply_to: ["contacto@pokemart.com.mx"]` solo si el dato de `negocio.ts` está lleno y es una dirección válida.
- **Cuándo no:** si el dato está pendiente o es inválido (por ejemplo, con un salto de línea).
- **Pruebas:** 2 nuevas en `prueba-correo-pago.ts`.
- **Lo que señaló la revisión:** hoy el dominio todavía no está confirmado, y un cliente podría responder a un buzón que no es de la tienda. Ahora el build de producción **también falla** si `correoContacto` no es del dominio de `MARCA.dominio`, y producción no puede desplegarse sin dominio.

### 3. Prueba de humo

- **El script:** `pruebas/humo-produccion.sh <URL>`. Solo lectura, sin compras ni escrituras. Imprime solo la ruta, el código y OK o FALLA, nunca los cuerpos. Sale con 1 si hay fallas y con 2 si se usa mal.
- **Contra `next start` local** (puerto 3100): **0 FALLA** (salida abajo).
- **Contra un puerto sin servidor:** 12 FALLA y sale con 1.
- **Cambio que necesitó:** el proxy respondía **307 a /login** a un POST sin sesión en `/admin/fotos/subir`. Ahora responde **401 en JSON**, porque esa ruta la llama `fetch`.
- **Por la revisión:**
  - la búsqueda de "Pedido #" ahora tolera el `<!-- -->` que mete React;
  - el sitemap debe tener al menos un `<loc>`.
- **Cómo usarlo:** PRODUCCION.md, sección 13.

### 4. 0014 (envío gratis)

**Escrita y probada solo en la base local de Docker. No está aplicada en desarrollo ni en producción.**

**Base:**
- **`ajustes_tienda`:** una fila con `envio_gratis_desde_centavos` en NULL, que significa sin envío gratis; Javi aún no da la cantidad. Tiene RLS y ningún permiso para la API.
- **`envio_gratis_desde_centavos()`:** la pueden ejecutar anon, authenticated y service_role, pero no PUBLIC.
- **`crear_pedido`:** misma firma y mismos permisos. Solo cambia el final: después de bloquear y descontar los productos en orden por id (como siempre) y de calcular el subtotal con los precios de la base, decide `envio = 0` si `subtotal >= monto`. **Una sola fuente de verdad:** la tabla.

**Código:**
- **`src/lib/envio.ts`:** `calcularEnvio()`, con la misma regla.
- **`src/lib/envio-gratis.ts`:** lee el monto con la función. Si no existe (desarrollo hoy), devuelve null: la tarifa normal, igual que el `crear_pedido` actual.
- **Carrito:** la cotización trae `envioGratis` y `faltanParaEnvioGratisCentavos`.
- **`LineaEnvio`** en el carrito y el checkout muestra "Gratis" o "Te faltan $X para envío gratis".
- **Correo, resultado y panel** muestran "Gratis".
- **Páginas informativas:** dicen que el envío gratis, si existe, se indica en el carrito y se aplica al crear el pedido. No escriben ningún monto.

**Cómo cambiar el monto** (SQL Editor, después de aplicar la 0014). Por ejemplo, $1,500.00:
```sql
update public.ajustes_tienda set envio_gratis_desde_centavos = 150000, actualizado_en = now();
-- quitarlo:
update public.ajustes_tienda set envio_gratis_desde_centavos = null, actualizado_en = now();
```

**Pruebas:**
- **SQL:** `supabase/pruebas/0014_prueba.sql` (10); la revisión mejoró sus puntos 1 y 10.
- **Locales:** `pruebas/carrito/prueba-envio-gratis.ts` (12).

**Desde cero en la base local** con 0001 a 0014:
- **158 pruebas SQL OK**;
- `verificar-permisos.sql`: **0 FALLA, 0 AVISO, 100 OK**.

### 5. Guía para cargar el catálogo

`docs/cargar-catalogo.md`, para Javi:
- campos con sus límites reales;
- fotos (JPG, PNG, WebP o AVIF hasta 4 MB, qué hacer con HEIC);
- reglas para descripciones propias;
- tabla para describir la condición de las cartas sueltas;
- plantilla de columnas para una hoja de cálculo.

### 6. PRODUCCION.md

- Ejemplos con `pokemart.com.mx`; ya no queda ningún "tudominio".
- **0013:** se aplica **solo si `verificar-permisos.sql` da alguna FALLA** después de la 0012.
- **0014:** solo con tu aprobación.
- **Secciones nuevas:**
  - **11, Google Workspace:**
    - MX `smtp.google.com`;
    - **un solo SPF** en la raíz con Google; el de Resend va en el subdominio `send.`, así que no se duplica, y cómo combinarlos si algún día hiciera falta;
    - DKIM `google._domainkey`, que convive con el de Resend;
    - DMARC empezando con `p=none`;
    - alias `pedidos@`;
  - **12, dominio:** la lista de lugares;
  - **13, prueba de humo;**
  - **14, merge a main:** paso a paso, con Pull Request, cómo comprobar que `paso6-experiencia` va incluida y qué hacer si hay conflictos. Por la revisión corregí la razón para no usar "Squash and merge": no borra tags, pero junta toda la historia en un solo commit.

### 7. npm audit

- **Antes:** 2 alertas, solo de desarrollo.
- **`npm audit fix` (sin `--force`):** cambió solo 3 paquetes **de desarrollo** en el lockfile:
  - `cross-spawn` 7.0.6 → 7.1.2;
  - `minimatch` (de typescript-eslint) 11.0.9 → 11.0.18;
  - `@isaacs/nonrecursive-glob-match` 1.1.0 → 1.1.9.

  Los tres están marcados `dev: true`, y `package.json` no cambió.
- **Después:** `npm audit` da **0**, y todas las pruebas pasan.

### 8. Dominio

Listo para que mañana solo cambie `MARCA.dominio` (más las variables de Vercel y los paneles). La lista de lugares está en PRODUCCION.md, sección 12:
- `MARCA.dominio`;
- `NEXT_PUBLIC_SITE_URL` y `CORREO_REMITENTE` en Vercel;
- Vercel → Domains;
- el webhook de Mercado Pago;
- Supabase → URL Configuration;
- Resend;
- Google Workspace;
- `correoContacto` (ya es `@pokemart.com.mx`).

**El dominio todavía no está puesto.**

### 9. Privacidad y Términos contra el código

| Afirmación | ¿Coincide? |
|---|---|
| Correo compartido con Mercado Pago | Sí: `payer.email` y los productos. |
| Correo compartido con Resend | Sí: los tres correos. Sigue `[PENDIENTE]` decidir el seguimiento de clics y aperturas. |
| IP guardada como HMAC por 24 h | **Corregido:** decía "identificador cifrado" y "se borra a las 24 horas". El código guarda una huella HMAC con clave secreta, que no es cifrado, y la borra con pg_cron cada hora cuando tiene más de un día, es decir, **entre 24 y 25 horas**. Ahora el texto lo dice así. |
| Plazo de conservación | Sí: `[PENDIENTE]` (`negocio.ts` y `ajustes_privacidad` en NULL). |
| Derechos ARCO | Sí: sección 7, con el correo de contacto. |
| Sin analítica ni publicidad; solo cookies técnicas | Sí: no hay scripts, píxeles ni cookies de terceros. Las cookies son `pedido_pendiente` y la sesión `sb-` del panel; el carrito va en localStorage. |
| Términos: 2 pedidos sin pagar, apartado de unos 30 minutos, sin pagos en efectivo, confirmación por el total exacto, reembolso por Mercado Pago (a mano) | Sí, coinciden con `crear_pedido` y `src/lib/pedidos/reglas.ts`. |

### 10. Revisión independiente

Un revisor que no había visto el trabajo no encontró nada de severidad alta.

**Corregido:**
1. El correo de contacto debe ser del dominio (build de producción).
2. Dos búsquedas de la prueba de humo que podían dar un OK falso.
3. La prueba 0014 número 10 no probaba lo que decía, y la número 1 no revisaba todos los permisos.
4. La razón para no usar "Squash and merge".
5. "Gratis" en el panel.
6. Una excepción demasiado amplia en el chequeo de prelanzamiento.
7. Redacción: "se aplica automáticamente".

**Sin cambios (información):** `verificar-permisos.sql` compara firmas sin el prefijo `public.` y no ve permisos por columna. Ya era así y no es una regresión.

**Revisado y bien:**
- la 0014 contra la 0003;
- la consistencia del envío entre carrito y pedido;
- desarrollo sin la 0014;
- el proxy;
- el DNS de Workspace;
- el lockfile.

### 11. Cierre

- **Pruebas locales:** **336/336** (14 archivos).
- **Lint, typecheck y build:** OK.
- **Base local desde cero (0001–0014):** **158/158** pruebas SQL; permisos **0 FALLA**.
- **Desarrollo (solo lectura):**
  - migraciones 0005 a 0012 registradas; 0001 a 0004 se corrieron a mano;
  - `verificar-permisos.sql`: **0 FALLA**, 1 AVISO (`productos_actualizar_updated_at`, función de disparador), 95 OK.
- **Stack local:** detenido.

## Commits

| Commit | Qué |
|---|---|
| `ede2e21` | URL solo de `NEXT_PUBLIC_SITE_URL`, `reply_to`, prueba de humo, 0014 y su código |
| `d695050` | Falso positivo del prelanzamiento, `npm audit fix`, guía del catálogo, PRODUCCION.md (secciones 11 a 14) y texto exacto del límite por IP |
| (este, tag `paso7-final`) | Correcciones de la revisión, CLAUDE.md y este informe |

Lint, typecheck, pruebas y build corridos en el último commit. `ede2e21` y `d695050` pasaron lint, typecheck y pruebas; el build completo corrió al final.

## Lo que me toca a mí (Fernando), en orden

1. **Decidir:**
   - aplicar la 0014 en desarrollo (yo la aplico y corro sus pruebas);
   - **aprobar o no el plan de MFA** (arriba);
   - el monto de envío gratis, cuando Javi lo dé.
2. **Dominio y correo:** comprar o confirmar `pokemart.com.mx`, configurar Google Workspace (sección 11) y avisarme para poner `MARCA.dominio`.
3. **Javi:** los datos que faltan en `negocio.ts` (domicilio, WhatsApp, horario, días para reportar, despacho, paqueterías, cobertura, factura, IVA) y cargar el catálogo con `docs/cargar-catalogo.md`.
4. **Abogado:** el borrador de devoluciones, los `[PENDIENTE]` legales, el plazo de conservación y quitar el "Borrador" de /terminos y /privacidad.
5. **Resend:** apagar el seguimiento de clics y aperturas.
6. **Producción:** seguir PRODUCCION.md, al final la prueba de humo, y hacer el merge con la sección 14.
7. **Opcional:** reiniciar tu `npm run dev` y borrar las imágenes de Supabase en Docker (unos 3.7 GB) si no vas a volver a probar en local.

## Pendientes reales (`npm run prelanzamiento`, 28)

```
  - src/config/negocio.ts → domicilioContacto: domicilio para recibir notificaciones
  - src/config/negocio.ts → whatsapp: WhatsApp de atención (10 dígitos) o null si no habrá
  - src/config/negocio.ts → horarioAtencion: horario de atención
  - src/config/negocio.ts → diasParaReportarProblema: días para reportar un problema con el pedido
  - src/config/negocio.ts → casosDevolucion: en qué casos se acepta una devolución (dañado, distinto al descrito, no llegó…)
  - src/config/negocio.ts → condicionesDevolucion: estado en que debe regresar el producto, quién paga el envío de regreso y en cuánto tiempo se reembolsa
  - src/config/negocio.ts → tiempoDespacho: tiempo de despacho después de confirmar el pago
  - src/config/negocio.ts → paqueterias: paqueterías con las que se envía
  - src/config/negocio.ts → cobertura: cobertura de envío (por ejemplo, toda la República)
  - src/config/negocio.ts → daFactura: si se emite factura (CFDI) y cómo pedirla
  - src/config/negocio.ts → preciosIncluyenIva: si los precios incluyen IVA
  - src/config/negocio.ts → plazoConservacionDatosDias: plazo de conservación de datos personales (lo decide un abogado)
  - src/config/marca.ts → dominio: dominio definitivo de la tienda
  - src/components/politica-devoluciones.tsx → la política de devoluciones se muestra como BORRADOR pendiente de revisión legal
  - src/app/(info)/privacidad/page.tsx:55 → plazo de conservación de los registros de Vercel
  - src/app/(info)/privacidad/page.tsx:85 → si en el futuro se quieren usar para promociones, agregar aquí esas finalidades secundarias y cómo negarse
  - src/app/(info)/privacidad/page.tsx:104 → desactivar en Resend el seguimiento de clics y de aperturas de los correos antes de lanzar o, si se deja activo, explicarlo aquí
  - src/app/(info)/privacidad/page.tsx:120 → confirmar la región del proyecto de producción de Supabase y de Vercel, y revisar con una persona abogada si estas transferencias requieren tu consentimiento expreso
  - src/app/(info)/privacidad/page.tsx:184 → plazo de respuesta conforme a la ley, a confirmar con una persona abogada
  - src/app/(info)/privacidad/page.tsx → sigue como BORRADOR (noindex y aviso amarillo): quitarlo solo cuando Fernando lo diga
  - src/app/(info)/terminos/page.tsx:54 → aclarar si las fotos son de la pieza exacta o de referencia
  - src/app/(info)/terminos/page.tsx:66 → qué pasa si un precio cambia entre que lo ves y pagas (revisar con una persona abogada; la ley obliga a respetar el precio anunciado)
  - src/app/(info)/terminos/page.tsx:136 → qué pasa si la dirección está mal o el paquete regresa
  - src/app/(info)/terminos/page.tsx:163 → ley aplicable y tribunales competentes, a revisar con una persona abogada
  - src/app/(info)/terminos/page.tsx → sigue como BORRADOR (noindex y aviso amarillo): quitarlo solo cuando Fernando lo diga
  - src/components/politica-devoluciones.tsx:52 → cambio por el mismo producto si hay existencias, reembolso, quién paga el envío de regreso y en cuánto tiempo se reembolsa
  - src/components/politica-devoluciones.tsx:60 → quién paga el envío de regreso, cómo se entrega el producto y en cuánto tiempo se reembolsa
  - src/components/politica-devoluciones.tsx:64 → qué aplica a las cartas sueltas (arrepentimiento y estado de conservación)
```

**Además, fuera del código:**
- MFA (sin implementar);
- la 0014 sin aplicar;
- el monto de envío gratis;
- las pruebas reales pendientes de CLAUDE.md:
  - el pago rechazado con OTHE;
  - el `order_id` al regresar a /checkout/resultado;
  - `currency`;
  - `not_allowed_types`.

## Resultados de las pruebas SQL en la BASE LOCAL desde cero (0001–0014), línea por línea: 158/158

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
OK    1. 3 permitidas, la 4a rechazada con segundos para reintentar (130 s)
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
===== 0014_prueba.sql
OK    1. ajustes_tienda: una fila, RLS, ningún permiso para anon/authenticated/service_role
OK    2. una sola fila; monto 0 o negativo rechazado (3/3)
OK    3. envio_gratis_desde_centavos(): anon/authenticated/service_role, sin PUBLIC; null
OK    4. sin monto de envío gratis: envío = tarifa (150.00)
OK    5. subtotal igual al monto: envío gratis y total = subtotal
OK    6. un centavo abajo del monto: envío = tarifa
OK    7. decide con el precio real de la base (sube: gratis; baja: tarifa)
OK    8. items = subtotal y total = subtotal + envío en los 5 pedidos
OK    9. crear_pedido: misma firma y permisos; productos en orden por id
OK    10. con piezas se crea (gratis); sin piezas: sin_stock y no se crea nada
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

## Resultados de las pruebas locales, línea por línea: 336/336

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
### pruebas/carrito/prueba-envio-gratis.ts
OK    sin monto (null): tarifa normal y sin "te faltan"
OK    subtotal igual al monto: gratis (igual que crear_pedido)
OK    un centavo abajo: tarifa y faltan $0.01
OK    muy por arriba: gratis
OK    carrito vacío: 0, pero no se anuncia como "gratis"
OK    monto de la base: solo enteros positivos; lo demás = sin envío gratis
OK    carrito/checkout: tarifa y "Te faltan $X para envío gratis"
OK    carrito/checkout: "Gratis" sin "te faltan"
OK    sin envío gratis configurado: solo la tarifa
OK    correo y resultado: envío 0 = "Gratis"
OK    el monto de envío gratis no está escrito en el código (solo en la base)
OK    cotizarCarrito usa la regla y el monto de la base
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
OK    sin NEXT_PUBLIC_SITE_URL: no hay URL (el dominio de la marca NO se usa como respaldo)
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
OK    reply_to = correo de contacto de negocio.ts (las respuestas llegan a un buzón real)
OK    correo de contacto pendiente o inválido: sin reply_to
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
OK    Resend sin respuesta: se corta a los 5 s (5003 ms) y cuenta como fallido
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
### pruebas/produccion/prueba-config.ts
OK    remotePatterns: solo el bucket productos del proyecto de NEXT_PUBLIC_SUPABASE_URL
OK    remotePatterns cambia con la variable (otro proyecto, otro patrón)
OK    CSP img-src: solo el proyecto de la variable
OK    CSP connect-src: solo 'self' (sin Supabase ni otros dominios)
OK    HSTS solo en la producción de Vercel
OK    fuera de desarrollo no hay allowedDevOrigins
OK    sin NEXT_PUBLIC_SUPABASE_URL: ningún proyecto permitido (no hay respaldo escrito)
OK    src/ y la configuración sin proyectos de Supabase, localhost ni 127.0.0.1
```
