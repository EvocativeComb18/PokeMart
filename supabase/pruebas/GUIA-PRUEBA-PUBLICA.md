# Guía de la prueba pública (túnel + Mercado Pago + correo)

Para hacerla con calma. Todo es en **desarrollo**: proyecto de Supabase de
desarrollo, usuario **vendedor de prueba** y usuario **comprador de prueba**
de Mercado Pago. Ningún paso usa dinero real ni la cuenta real de Javi.

Si aún no tienes cloudflared: `brew install cloudflared`.

Reglas mientras pruebas:
- No pegues claves en el chat ni en capturas. Las líneas del terminal que
  empiezan con `[pagos]`, `[webhook]`, `[correo`, `[mercadopago`,
  `[resultado` y `[pedidos` solo tienen ids y códigos: esas sí me las puedes
  pegar. Ojo: el id del pedido (uuid) permite ver la página de resultado de
  ese pedido (productos y total, sin datos personales); compártelo solo
  conmigo.
- Si algo sale distinto a lo esperado, anota el número de prueba, la hora y
  copia las líneas del terminal de ese momento.

---

## 0. Antes de empezar (5 minutos)

1. Estar en la rama correcta y al día:
   ```
   cd ~/tienda-cartas
   git checkout paso6-experiencia
   git pull
   npm install
   ```
2. En `.env.local` deben existir estas variables (con valor; aquí NO se
   escriben los valores):
   - `NEXT_PUBLIC_SITE_URL` (la cambias en el paso 2)
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
     `SUPABASE_SERVICE_ROLE_KEY` (proyecto de DESARROLLO)
   - `MERCADOPAGO_ACCESS_TOKEN`: credenciales de **producción del usuario
     vendedor de PRUEBA** (nunca las de la cuenta real)
   - `MERCADOPAGO_WEBHOOK_SECRET` (la sacas en el paso 3)
   - `RESEND_API_KEY`, `CORREO_REMITENTE`, `CORREO_REDIRIGIR_A`
3. Ten a la mano el **usuario comprador de prueba** de Mercado Pago (correo y
   contraseña) para pagar. Úsalo en una **ventana privada** o en otro
   navegador, para no mezclarlo con la sesión del vendedor.
4. Tarjetas de prueba: en la documentación de Mercado Pago, busca "Tarjetas de
   prueba" (México). El **nombre del titular** decide el resultado:
   - `APRO`: pago aprobado
   - `OTHE`: rechazado por error general
   - `CONT`: pendiente de pago

   Usa el número de tarjeta, el CVV y la fecha que indique esa página (pueden
   cambiar; no las copio aquí para no dejar datos viejos).

## 1. Arrancar la tienda

En una terminal:
```
npm run dev
```
Déjala abierta: **ahí salen los registros que vamos a revisar**.

## 2. Abrir el túnel y poner la URL pública

1. En **otra** terminal:
   ```
   cloudflared tunnel --url http://localhost:3000
   ```
2. Busca la línea con la dirección `https://algo-al-azar.trycloudflare.com` y
   cópiala. **Cambia cada vez** que abres el túnel.
3. En `.env.local`, cambia:
   ```
   NEXT_PUBLIC_SITE_URL=https://algo-al-azar.trycloudflare.com
   ```
   (sin `/` al final).
4. Detén `npm run dev` (Ctrl+C) y vuelve a correrlo. Las variables
   `NEXT_PUBLIC_` solo se leen al arrancar.
5. Abre la URL del túnel en el navegador: debe verse la tienda.

## 3. Webhook en el panel de Mercado Pago

Con la sesión del **vendedor de prueba**:
1. Mercado Pago Developers → **Tus integraciones** → la aplicación del
   vendedor de prueba → **Webhooks** → **Configurar notificaciones**.
2. URL (la de producción del panel, porque usamos credenciales de producción
   del vendedor de prueba):
   ```
   https://algo-al-azar.trycloudflare.com/api/mercadopago/webhook
   ```
3. Evento: marca **solo "Order (Mercado Pago)"**.
4. **Guardar**. Luego **revelar la clave secreta**, copiarla y ponerla en
   `.env.local`:
   ```
   MERCADOPAGO_WEBHOOK_SECRET=la_clave_que_copiaste
   ```
5. Reinicia `npm run dev` otra vez.
6. Si el panel tiene un botón de "simular" o "probar", **úsalo solo si su
   aviso trae el tipo `order`**. Lo normal es que salga `firma_invalida` o
   `ignorado`, porque el aviso simulado no corresponde a una orden real. No es
   grave; la prueba buena es la del pago real.

> Cada vez que abras un túnel nuevo, repite los pasos 2 y 3.1–3.2 (URL nueva).
> La clave secreta normalmente no cambia.

## 4. Lista de pruebas

Para cada prueba: **qué hacer**, **qué debes ver** y **qué líneas buscar en el
terminal**. Copia las líneas que se pidan.

### A. Pago aprobado con regreso automático
1. Con la URL del túnel: agrega un producto al carrito → **Continuar al pago** →
   llena los datos (usa un correo cualquiera; el correo real llega a
   `CORREO_REDIRIGIR_A`) → acepta términos → **Ir a pagar con Mercado Pago**.
2. En Mercado Pago, inicia sesión con el **comprador de prueba** y paga con
   la tarjeta con titular `APRO`.
3. **Esperado:**
   - Mercado Pago te regresa **solo** (sin pulsar nada) a
     `/checkout/resultado?pedido=...`.
   - La página dice "¡Gracias! Tu pago se confirmó." y "Te enviaremos la
     confirmación a tu correo.".
   - El contador del carrito vuelve a 0.
4. **Terminal:**
   - `[resultado/regreso] pedido=... con_order_id=si|no` → **anota si/no**
     (prueba G).
   - `[webhook] firma=ok orden=...` → la firma coincidió (desde el
     2026-12-17 solo se acepta `data.id` en minúsculas; ver prueba E).
   - `[pagos] pedido=... orden=... confirmar_pago=pagado` → debe salir
     **una sola vez** por pedido; las siguientes deben decir `ya_pagado`.
   - `[correo/pago] pedido=... resultado=enviado`.
   - No debe salir `firma_invalida`, `codigo=` ni `http=`.

### B. Rechazado y volver a intentar
Corregido el 2026-12-15: en la prueba del 14 de diciembre Mercado Pago **no**
dejó reintentar en el mismo checkout después del rechazo (con la API de
Orders, un cobro rechazado cierra la orden). Lo que antes decía esta guía
("deja intentar con otra tarjeta") estaba mal.

1. Nuevo pedido → en Mercado Pago paga con titular `OTHE`.
2. **Esperado en Mercado Pago:** muestra el rechazo. Si te deja intentar con
   otra tarjeta, anótalo (sería distinto a lo que vimos) y sigue en el paso 3.
3. **Regresa a la tienda** (botón de volver de Mercado Pago o abre `/carrito`):
   - En /carrito debe salir **"El pago de tu pedido #N no se completó."** con
     el botón **"Cancelar y volver a intentar"**. **No** debe salir
     "Completar pago".
   - Si en cambio sale "Tienes un pedido sin pagar… Completar pago", el aviso
     de rechazo aún no llegó (`mp_estado` sigue vacío): abre
     `/checkout/resultado?pedido=<id>` una vez para que la tienda consulte la
     orden, y vuelve a /carrito.
4. Pulsa **Cancelar y volver a intentar**.
   - **Esperado:** te lleva a `/checkout` con "Cancelamos tu pedido anterior
     y liberamos sus piezas. Tu carrito sigue igual…" y tus productos siguen
     en el carrito.
   - Haz un pedido nuevo y paga con `APRO` → "¡Gracias!".
5. **Terminal** (cópiame estas líneas; no tienen datos personales):
   - `[pagos/diagnostico] … status=… status_detail=… confirmar_pago=no_aprobado`
     → **anota `status` y `status_detail`** (esperamos `status=failed`);
   - `[pendiente/reintentar] pedido=… resultado=cancelado`;
   - después, **un** `confirmar_pago=pagado` para el pedido nuevo.

### C. Abandono, aviso y cancelar
1. Nuevo pedido → en Mercado Pago **cierra la pestaña** sin pagar.
2. Abre `/carrito` con la URL del túnel.
3. **Esperado:** aviso "Tienes un pedido sin pagar (#N). Vence en X minutos."
   (X ≈ 27: los minutos se cuentan contra la orden de Mercado Pago, que vence antes).
4. Pulsa **Cancelar pedido**.
5. **Esperado:** "Cancelamos tu pedido #N y liberamos sus piezas." y el aviso
   ya no vuelve a salir al recargar. En el catálogo, el stock del producto
   vuelve a como estaba.
6. **Terminal:** no debe salir `[mercadopago/cancelar_orden]` (solo sale si
   hay error). Si sale con `http=...`, cópiala.
7. Extra: abre el enlace del checkout que dejaste abierto (si lo tienes): Mercado
   Pago ya no debe dejar pagar esa orden.

### D. Límite de pedidos sin pagar
1. Crea 2 pedidos sin pagarlos (cierra Mercado Pago las dos veces) con el
   **mismo correo**.
2. Intenta un tercero con el mismo correo **en el mismo navegador**.
3. **Esperado:** "Ya tienes un pedido sin pagar (#N). Vence en X minutos…" y
   un botón **Completar pago**.
4. Repite el tercer intento en **otro navegador** (sin la cookie).
5. **Esperado:** "Ya hay pedidos sin pagar con este correo o teléfono.
   Intenta de nuevo en máximo 30 minutos." (sin minutos exactos).
6. Al terminar: desde /carrito solo puedes cancelar el **último** pedido de
   ese navegador (la cookie recuerda uno). El otro se libera solo cuando
   vence (unos 30 min) o puedes crear cada pedido en un navegador distinto y
   cancelarlo ahí.

### E. Webhook con firma real (RESUELTO el 2026-12-17)
- La prueba real dio `firma=minusculas` en todos los avisos. El código ya
  acepta **solo** `data.id` en minúsculas y registra `[webhook] firma=ok`.
- **Esperado ahora:** `firma=ok` en todos los avisos y ningún
  `firma_invalida`. En el panel de Mercado Pago (Webhooks → historial de
  notificaciones), los avisos deben tener respuesta **200**.

### F. Correo
- En el buzón de `CORREO_REDIRIGIR_A`: asunto
  "[PRUEBA] PokeMart: recibimos el pago de tu pedido #N".
- **Esperado:** número de pedido, productos, envío, total, enlace "Ver mi
  pedido" (abre la página del túnel) y el aviso de tienda independiente.
- **No debe** traer nombre, teléfono ni dirección.
- Recarga la página de resultado varias veces: **no** debe llegar un segundo
  correo del mismo pedido.

### G. ¿Llega `order_id` al regresar?
- Respuesta en la línea `[resultado/regreso] ... con_order_id=si|no` de la
  prueba A.

### H. Revisar cada línea `confirmar_pago=`
Al terminar, copia **todas** las líneas `[pagos]` y `[pagos/diagnostico]`.
Para cada pedido, la secuencia esperada es:
- (opcional) `no_aprobado` mientras está pendiente o rechazado,
- **un solo** `pagado` (o `pagado_tras_vencer`),
- después solo `ya_pagado`.

Cualquier otra cosa (`pagado` dos veces, `monto_distinto`, `orden_distinta`,
`pago_duplicado`, `pagado_sin_stock`) me la pasas con su línea
`[pagos/diagnostico]`.

### I. (Opcional, 35 minutos) Orden vencida
1. Crea un pedido y no pagues.
2. A los ~28 minutos, el checkout de Mercado Pago ya no debe dejar pagar (la
   orden vence antes que el pedido).
3. A los ~27 minutos el aviso de /carrito deja de ofrecer **Completar pago**
   (ya no da tiempo de pagar).
4. A los 30–35 minutos el pedido se cancela solo (pg_cron corre cada 5
   minutos) y el stock vuelve al catálogo.

## 5. Si algo falla

- **Los botones (Completar pago, Cancelar, Ir a pagar) no hacen nada o salen
  errores de "Server Action" / "origin"** → copia el error del terminal; agrego
  el túnel a `serverActions.allowedOrigins` (solo desarrollo).
- **Pago en proceso:** si un pago queda "en proceso" (por ejemplo, con
  titular `CONT`), /carrito y la página de resultado deben decir que está
  en proceso, que el pedido no se prepara hasta que se acredite y que no
  pagues otra vez, con el enlace "Ver el estado de mi pedido". **Nunca**
  debe salir "Completar pago".
- **Pagos en efectivo:** en el checkout de Mercado Pago **no** deben aparecer
  OXXO ni pago en cajero. Si aparecen, avísame: los términos dicen que no se
  aceptan.
- **`[mercadopago/crear_orden] http=400`** → Mercado Pago rechazó la orden
  (posibles causas: el vencimiento `PT…M`, `not_allowed_types` con
  `ticket`/`atm`, o la moneda). Copia la línea y la hora.
- **`[webhook] resultado=firma_invalida`** en un pago real → revisa que la
  clave secreta sea la del panel del vendedor de prueba y reinicia
  `npm run dev`.
- **`[webhook/sin_secreto]`** → falta `MERCADOPAGO_WEBHOOK_SECRET` en
  `.env.local` (y reiniciar).
- **No llega el correo** → busca `[correo/resend] http=...` o `[correo/red]` y
  cópiala. Un `http=403`/`422` suele ser el remitente o el destinatario
  (con `onboarding@resend.dev` solo se puede mandar al correo de tu cuenta de
  Resend).

## 6. Al terminar

1. Cierra el túnel (Ctrl+C en su terminal).
2. En `.env.local` regresa `NEXT_PUBLIC_SITE_URL=http://localhost:3000` y
   reinicia `npm run dev`.
3. Mándame: la respuesta de G (order_id), si salió algún `firma_invalida`, las
   líneas `[pagos]`, `[webhook]`, `[correo`, `[mercadopago` y `[resultado` del
   terminal, y cualquier cosa rara con su hora.
