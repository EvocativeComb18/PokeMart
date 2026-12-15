# Informe: pagos que no se completan, cancelar pedidos pagados (0009) y fotos

Rama `paso7-admin`, con push hecho. Fecha: 2026-12-15.
- Sin producción ni compras.
- No leí `.env.local` ni ninguna clave.
- Sin merge a main.
- **La 0009 está escrita y NO aplicada.**

Informes anteriores en git:
- `git show 3ed2080:INFORME-ADMIN.md` (etapa B y 0008);
- `git show 3485251:INFORME-ADMIN.md` (etapa A).

## Archivos para adjuntar

| Archivo | Qué es |
|---|---|
| `INFORME-ADMIN.md` | Este informe |
| `supabase/migrations/0009_cancelar_pagado_y_contador.sql` | Migración 0009 (**sin aplicar**) |
| `supabase/pruebas/0009_prueba.sql` | 12 pruebas con rollback de la 0009 (**sin correr**: requieren la 0009) |
| `supabase/pruebas/GUIA-PRUEBA-PUBLICA.md` | Guía con la prueba B corregida |
| `pruebas/pagos/prueba-pedido-pendiente.ts` | 21 pruebas locales del pedido pendiente y de la página de resultado |
| `pruebas/admin/prueba-etapa-b.ts` | 69 pruebas locales (fotos, pedidos, correo de envío y cancelar pagado) |

## Commits de este bloque

| Commit | Qué |
|---|---|
| `0187b08` | Fotos: el formato se decide solo por los primeros bytes |
| `ccd956b` | Pedido pendiente según el `mp_estado` guardado: pagable, rechazado o en proceso |
| `8d82b41` | Migración 0009 (sin aplicar) y el botón "Cancelar pedido pagado" del panel |
| `64a40ed` | Correcciones de la revisión independiente |
| (este) | INFORME-ADMIN.md |

Lint, typecheck y build pasaron antes de cada commit.

## 1. Pago que no se completó: "Cancelar y volver a intentar"

El aviso de /carrito y /checkout, la página de resultado, el mensaje de límite y la acción "Completar pago" deciden por el **`mp_estado` guardado**. Ese valor lo escribe `confirmar_pago` al consultar la orden.

| `mp_estado` | Qué ve el cliente |
|---|---|
| vacío, `created`, `action_required` | "Tienes un pedido sin pagar… Vence en X minutos", con **Completar pago** y **Cancelar pedido** |
| `failed`, `canceled`, `expired` | "El pago de tu pedido #N no se completó… No se hizo ningún cargo", con **Cancelar y volver a intentar**. **Nunca** "Completar pago" |
| `processing`, `in_process` | Pago en proceso (punto 2). Sin "Completar pago" y sin "Cancelar" |

**Qué hace "Cancelar y volver a intentar":**
1. Solo funciona si el pedido es el de la cookie de este navegador.
2. Pide a Mercado Pago cancelar la orden. Si responde que ya está cerrada (409 + `failed`/`canceled`/`expired`), **cuenta como éxito**.
3. Cancela el pedido aquí, devuelve el stock y borra la cookie.
4. Te manda a `/checkout?aviso=reintentar`. El carrito sigue intacto porque vive en el navegador.
5. Si hay un error de red, el pedido no se toca y pide intentar en un momento.

**Registros sin datos personales para la prueba con OTHE:**
- `[pagos/diagnostico] … status=… status_detail=… confirmar_pago=no_aprobado` (ya existía): ahí salen `status` y `status_detail`;
- `[pendiente/reintentar] pedido=<id> resultado=<cancelado|…>`.

**`GUIA-PRUEBA-PUBLICA.md`:** reescribí la prueba B ("Rechazado y volver a intentar") y agregué qué esperar con un pago en proceso. También volví a poner la "e" que se había borrado en "aquí NO se".

## 2. Pago en proceso

- **Aviso de /carrito y /checkout:** "El pago de tu pedido #N está en proceso. Mercado Pago todavía lo está revisando. Tu pedido NO se prepara hasta que el pago se acredite. No vuelvas a pagar." Lleva el enlace **"Ver el estado de mi pedido"** y no ofrece "Completar pago" ni "Cancelar".
- **Si el correo está configurado**, el aviso agrega: "Si se acredita, te enviaremos la confirmación por correo; si hubiera algún problema con tu pedido, te contactaremos". Lo dejé así porque un pago que se acredita después de que el pedido venció y ya no hay piezas no recibe correo. Sin correo configurado dice "Revisa el estado de tu pedido más tarde".
- **`/checkout/resultado`:** tiene el caso nuevo `en_proceso`, con el mismo texto y el enlace al estado.
- **Espera automática:** ahora separa "en proceso" (Mercado Pago lo dice) de "tiempo agotado" (después de 2 minutos sin respuesta).
- **Pedido cancelado por la tienda:** lo agregué por la revisión. Si Javi cancela un pedido pagado, la página de resultado dice "Tu pedido fue cancelado… El reembolso de tu pago se hace a través de Mercado Pago", en vez de "lo estamos revisando".

## 3. Migración 0009 (escrita, NO aplicada)

**`admin_cancelar_pedido_pagado(pedido, motivo)`:**
- solo para pedidos en estado `pagado`;
- revisa `is_admin()` por dentro;
- bloquea **primero el pedido** y luego **todos sus productos en orden por id**, en una sola pasada (la misma regla de la 0006);
- devuelve el stock exacto y deja el pedido `cancelado` con fecha;
- guarda el motivo en la columna nueva `motivo_cancelacion`, que no va a los eventos ni a los registros;
- registra el evento `pedido_cancelado` (agregado al check) con un detalle fijo: "cancelado por admin; stock devuelto".

Respuestas: `cancelado`, `ya_cancelado`, `ya_enviado`, `no_pagado` y `no_existe`.

**`admin_contadores`:** "por_enviar" ahora exige `mp_estado = 'approved'`.

**Pruebas (`0009_prueba.sql`, 12, sin correr):**
1. sin sesión y service_role no pueden ejecutarla; además revisa `has_function_privilege`;
2. un usuario sin rol admin recibe `no_autorizado`;
3. motivo inválido;
4. pedido sin pagar;
5. pedido enviado;
6. pedido inexistente;
7. stock exacto (+2 Pikachu, +3 Lugia) y motivo guardado;
8. cancelar otra vez no vuelve a subir el stock;
9. evento con detalle fijo y sin datos personales;
10. no se reclama el correo de pago;
11. orden de bloqueo;
12. contador.

La revisión independiente leyó el SQL: es válido en Postgres 17 y las 12 pruebas deberían pasar. Eso solo se confirma al aplicarla.

**En el panel:** el detalle de un pedido pagado tiene el bloque **"Cancelar pedido pagado"**, con motivo y la casilla "Ya hice o haré el reembolso en Mercado Pago; esto no devuelve el dinero". El texto explica que el reembolso se hace en el panel de Mercado Pago, en el detalle de ese pago. **Hasta que apliques la 0009, ese botón responde con un error genérico.**

**Después de cancelar:**
- si Mercado Pago repite el aviso aprobado del mismo cobro, responde `ya_pagado`: no revive el pedido ni manda correo;
- si llega el aviso `refunded`, el pedido queda "en revisión" (pago revertido) y Javi lo resuelve con una nota.

## 4. Cookie del aviso (pruebas C y D)

- **Qué encontré:** tú reportaste que todo funcionó salvo la prueba B, así que C (abandonar, aviso y cancelar) y D (límite de pedidos sin pagar) pasaron en tu prueba. Yo no las corrí: requieren pagos reales en Mercado Pago. No había comentado su resultado; lo hago ahora. No vi registros de esas pruebas.
- **Qué corregí en este bloque:** el aviso ya no ofrece "Completar pago" con una orden cerrada o en proceso. Antes, después de un rechazo, mandaba a un checkout que ya no se podía pagar; eso es lo que viste en la prueba B. El mensaje de límite también respeta la situación.
- **Límites conocidos (sin cambios):**
  - la cookie solo recuerda el **último** pedido de ese navegador y dura 1 hora;
  - en otro navegador, el mensaje de límite es el general ("máximo 30 minutos"), a propósito, para no revelar pedidos ajenos.
- **Qué falta probar:**
  - el aviso de **pago rechazado** y "Cancelar y volver a intentar" (prueba B con OTHE);
  - el aviso de **pago en proceso** (titular `CONT`);
  - que tras cancelar y reintentar el carrito siga igual y se pueda pagar un pedido nuevo;
  - que en otro navegador no salga el aviso.

## 5. Fotos

- **El formato se decide SOLO por los primeros bytes.** Se ignoran la extensión y el tipo que declara el navegador. Se sube con el content-type detectado y el nombre final usa esa extensión (`uuid.webp`).
- **Tu caso:** un WebP real con extensión `.jpg` o `.png` ahora se acepta como `.webp`.
- **Se siguen rechazando:** SVG, HTML o texto, GIF, PDF, archivos de más de 4 MB y HEIC. Las fotos HEIC del iPhone tienen un mensaje propio que explica cómo exportarlas como JPG.
- **JPG en CMYK:** se acepta como JPG. Empieza igual que cualquier JPG y Next.js lo convierte al mostrarlo; conviene verlo una vez en tu prueba.
- **Mensajes:** todos dicen los formatos aceptados: "JPG, PNG, WebP o AVIF (máximo 4 MB)".
- **Registro de rechazos** (`[admin/fotos/rechazada]`), sin datos personales:
  - motivo, formato detectado, tamaño e id del producto;
  - los primeros 8 bytes en hexadecimal; si el archivo parece texto (un CSV, por ejemplo) se omiten;
  - nunca el nombre del archivo.

## 6. Correos de prueba en tu Gmail

Revisé **solo** los mensajes con "[PRUEBA] PokeMart" en el asunto, incluida la papelera. No abrí otros correos ni copié datos personales al repositorio.

- **Cuántos:** 2, los dos de confirmación de pago, del 14 de diciembre, de "PokeMart <onboarding@resend.dev>".
  - pedido **#1066**: 1 producto, total $180.00;
  - pedido **#1068**: 1 producto, total $799.00.
- **Duplicados:** ninguno. En la base, los dos tienen el correo marcado como enviado una sola vez.
- **Contenido:** cada uno trae número de pedido, productos, envío, total, el aviso de tienda independiente y el enlace a `/checkout/resultado?pedido=<uuid del mismo pedido>` en la URL de tu túnel. El túnel ya está cerrado, así que el enlace ya no abre; es lo esperado.
- **Datos personales:** ninguno de los dos trae nombre, teléfono ni dirección.
- **Correos de envío:** todavía no hay. La paquetería y la guía escapadas solo se pueden revisar cuando marques un pedido como enviado.
- **Hallazgo:** Resend tiene activado el **seguimiento de clics y aperturas**. Reescribe "Ver mi pedido" para que pase por `resend-clicks.com`, con el uuid del pedido dentro, y agrega un píxel invisible. Antes de lanzar, desactívalo en Resend o menciónalo en el Aviso de privacidad (anotado en CLAUDE.md).
- **Pedido #1031:** está pagado sin correo. Se pagó el 10 de diciembre, antes de que existiera el correo. Si alguien abre su página de resultado, el correo se mandaría entonces.

## Resultados, línea por línea

**`pruebas/pagos/prueba-pedido-pendiente.ts`: 21/21 OK**
```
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
OK    resultado: pagado sigue igual
OK    resultado: pagado y luego cancelado por la tienda → cancelado_por_tienda (no "lo estamos revisando")
OK    resultado: pagado sin stock (cancelado sin cobro confirmado) sigue en revisión
OK    cancelar con orden fallida (409 de MP): cuenta como éxito y cancela aquí
```

**`pruebas/admin/prueba-etapa-b.ts`: 69/69 OK**
```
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
```

**Otras pruebas locales:**
- `pruebas/admin/prueba-guard-admin.ts`: 55/55 OK.
- Correo de pago, cancelar y firma: OK.

**En tu `npm run dev`:**
- `/carrito`, `/checkout` y `/checkout/resultado?pedido=<uuid inexistente>` responden 200 sin errores.
- `/checkout?aviso=reintentar` muestra el texto fijo, y `/checkout?aviso=<script>` no muestra nada.
- `/admin/pedidos` sin sesión responde 307 a `/login`.

**En la base:** no corrí pruebas SQL, porque la 0009 no está aplicada. Solo hice consultas de lectura:
- el nombre del check que la 0009 reemplaza: `pedidos_eventos_accion_check`;
- los pedidos #1031, #1066 y #1068 (estado, total y correo marcado).

## Revisión independiente

No encontró nada grave.

**Corregido (`64a40ed`):**
- **Pedido cancelado por la tienda:** la página de resultado decía "lo estamos revisando". Ahora tiene su propio caso.
- **Promesa de correo:** el texto de pago en proceso ya no la hace tajante.
- **"Cancelamos tu pedido anterior":** salía también cuando el pedido no existía. Ya no.
- **Botón de reintento en la espera automática:** ahora solo sale si el pedido sigue pendiente.
- **Registro de fotos:** con 8 bytes y nada si el archivo es texto.
- **Prueba 1 de la 0009:** ahora revisa los permisos con `has_function_privilege`.
- Una variable sin usar.

**Pendiente (anotado en CLAUDE.md):**
- mostrar `motivo_cancelacion` en el panel después de aplicar la 0009;
- no desplegar esta rama antes que la 0009.

## Lo que te toca

TE TOCA A TI:
1. **Revisa la 0009** y dime si la aplico en desarrollo. Después corro sus 12 pruebas y las anteriores:
   ```
   open supabase/migrations/0009_cancelar_pagado_y_contador.sql
   ```
2. **Fotos:** `git pull` y reinicia `npm run dev`. Luego, en un producto:
   - sube tu WebP con extensión `.jpg` y el de `.png`: deben aceptarse;
   - sube una foto HEIC del iPhone: debe salir el mensaje de exportar como JPG;
   - sube un `.txt` renombrado a `.jpg`: debe rechazarse con los formatos aceptados;
   - si tienes un JPG en CMYK, súbelo y revisa que se vea bien en el catálogo.
3. **Pago rechazado (prueba B de la guía, con túnel):** paga con titular `OTHE`.
   - Vuelve a /carrito: debe salir "El pago de tu pedido #N no se completó" con **Cancelar y volver a intentar** y sin "Completar pago".
   - Púlsalo: debes llegar a /checkout con tu carrito intacto.
   - Pégame las líneas `[pagos/diagnostico]` y `[pendiente/reintentar]`.
4. **Pago en proceso (opcional, titular `CONT`):** /carrito y la página de resultado deben decir "en proceso", con el enlace al estado y sin "Completar pago".
5. **Correo de envío:** marca un pedido pagado como enviado desde el panel. Así aparece el correo "[PRUEBA] … va en camino" y reviso que la paquetería y la guía vengan bien escapadas.
6. **Resend:** desactiva el seguimiento de clics y aperturas, o dime si prefieres mencionarlo en el Aviso de privacidad.
