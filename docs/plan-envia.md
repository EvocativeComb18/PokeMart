# Plan: integrar Envía.com (fase 2) — evaluación, SIN código

Fecha: 2026-12-17. Estado: **propuesta**. Las guías automáticas están **fuera
del alcance de la fase 1** (CLAUDE.md). Este documento solo evalúa la
integración para decidir después.

Fuente: documentación pública de la API de Envía (docs.envia.com), leída el
2026-12-17. Lo que la documentación **no** dice está marcado como
**NO DOCUMENTADO**: hay que confirmarlo con Envía antes de programar.

## 1. Qué resolvería

Hoy (fase 1), así funciona el envío:
- La tienda cobra una **tarifa fija** de envío (`src/lib/envio.ts`).
- Javi compra la guía a mano en la página de la paquetería y la copia en el
  panel con "Marcar enviado" (paquetería + número de guía).
- Sale el correo de envío.

Con Envía, Javi podría:
1. ver precios de varias paqueterías (DHL, Estafeta, FedEx, Redpack, etc.)
   desde el panel;
2. **generar la guía con un botón**, que se paga con el saldo prepagado de su
   cuenta de Envía, e imprimir el PDF;
3. dejar que el pedido se marque "enviado" con la guía y el enlace de rastreo
   sin escribirlos a mano;
4. opcional: recibir los cambios de rastreo por webhook (entregado, en
   tránsito, incidencia).

## 2. La API (lo que importa para esta tienda)

| Tema | Lo documentado |
|---|---|
| Autenticación | `Authorization: Bearer <token>`. El token se crea en el panel de Envía (Developer → API Keys). Un token **solo sirve en su ambiente** (pruebas o producción). |
| Ambientes | Pruebas (sandbox, gratis según la documentación): `api-test.envia.com`, con su propia cuenta (`accounts-sandbox.envia.com`). Producción: `api.envia.com`. Las consultas de administración (webhooks, paqueterías) van por `queries.envia.com` y `queries.test.envia.com`. |
| Cotizar | `POST /ship/rate/`, **una paquetería por llamada**. Hay que mandar origen, destino, paquetes (peso, medidas, contenido, valor declarado) y paquetería. La respuesta trae servicio, precio total, moneda y días estimados. |
| Generar guía | `POST /ship/generate/` con paquetería **y servicio** elegidos, y `printFormat`/`printSize` (por ejemplo `PDF` y `STOCK_4X6`). La respuesta trae `shipmentId`, `trackingNumber`, `trackUrl`, `label` (URL del PDF), `totalPrice` y `currency`. |
| Cancelar guía | `POST /ship/cancel/`. **Si la paquetería aún no la escanea**, el saldo se devuelve solo (`refundedAmount`, `balanceReturned`). Cada paquetería tiene su propio plazo (error 1120 si ya no se puede): **plazo exacto NO DOCUMENTADO**. |
| Rastreo | `POST /ship/generaltrack/` (consulta) o webhook de rastreo (aviso). |
| Recolección | `POST /ship/pickup/` (una por día por dirección, error 1130). |
| Código postal | `GET geocodes.envia.com/zipcode/MX/{cp}` (sin token): sirve para validar el CP y llenar colonia, ciudad y estado en el checkout. |
| Paqueterías de México | `GET queries.envia.com/carrier?country_code=MX`. |
| Errores | **Ojo:** muchas fallas responden **HTTP 200** con `{"meta":"error","error":{…}}`: hay que revisar `meta`, no solo el código HTTP. Saldo insuficiente: 402 o error 1110 (no reintentar). Fallas de la paquetería (1300, 1401): reintentar con espera. |
| Webhooks | Tipos: 3 (rastreo simple), 4 (rastreo e-commerce) y 5 (**cargos extra**: sobrepeso, devolución a origen…). Vienen **firmados**: `X-Webhook-Signature: v1=<hex>` = HMAC-SHA256 de `<timestamp>.<evento>.<cuerpo crudo>` con el secreto de 64 caracteres. Hasta 8 reintentos. La documentación se contradice en el tiempo de espera (5 u 8 s) y en la ruta de prueba: hay que confirmarlo. |
| Límite de peticiones | **NO DOCUMENTADO** en las páginas leídas. |

## 3. Costos

- **Modelo prepago:** cada guía se descuenta del saldo de la cuenta de Javi
  en Envía. Si no hay saldo, no se genera.
- **Cuota de la API o suscripción:** **NO DOCUMENTADA**. Confirmar con Envía
  si usar la API cuesta algo aparte del precio de cada guía.
- **Precio de la guía:** depende de la paquetería, el servicio, el peso o
  volumen, el origen y el destino. Ejemplo público (blog de Tiendanube,
  agosto de 2026): unos $96 MXN de CDMX a San Miguel de Allende contra
  $161 de Mexpost. **No es una tarifa garantizada.**
- **Cargos después de enviar (riesgo real):** si el peso o las medidas
  reales no coinciden con lo declarado, la paquetería cobra **sobrepeso**,
  que llega como webhook tipo 5 y se descuenta del saldo. También puede
  haber **zona extendida** (destinos lejanos), devolución a origen y seguro.
  Montos y reglas **NO DOCUMENTADOS** en lo leído (hay páginas de
  "Overweight" y "Additional charges" por revisar).
- **Comparación con hoy:** la tarifa fija que cobra la tienda puede quedar
  por debajo de la guía real en destinos caros. Con Envía se ve el costo real
  de cada pedido y se puede ajustar la tarifa fija con datos.

## 4. Opciones

### Opción A (recomendada para empezar): solo en el panel
- El cliente sigue pagando la **tarifa fija**; el checkout no cambia.
- En el detalle de un pedido **pagado**, el panel muestra "Cotizar guía".
  Para eso:
  1. llama a `/ship/rate/` por cada paquetería activa;
  2. muestra precio y días;
  3. Javi elige y pulsa "Generar guía".
- El servidor llama a `/ship/generate/`, guarda `shipmentId`, número de
  guía, paquetería, `trackUrl` y el costo, y marca el pedido enviado con la
  función que ya existe (`admin_marcar_enviado`). Se manda el correo de
  envío, ahora con el enlace de rastreo.
- "Cancelar guía" mientras la paquetería no la escanee.
- **Ventajas:** no toca el pago ni el precio que ve el cliente; si Envía
  falla, Javi sigue haciendo la guía a mano como hoy.

### Opción B (después): cotización en el checkout
- El checkout pediría el CP, cotizaría con varias paqueterías y el cliente
  elegiría el envío.
- **Problemas:**
  - una llamada por paquetería alarga el checkout;
  - el precio del envío tendría que **congelarse en el servidor** dentro del
    pedido (regla: el precio lo calcula el servidor) y respetarse aunque la
    guía cueste distinto al día siguiente;
  - si Envía no responde, la tienda no puede vender (hace falta la tarifa
    fija de respaldo);
  - más datos personales salen antes de que haya compra.
- Conviene solo cuando haya volumen y datos de la opción A.

### Opción C: webhooks de rastreo
- Endpoint `/api/envia/webhook` con verificación de firma, igual que el de
  Mercado Pago.
- Guardaría el último estado de rastreo y avisaría de cargos extra (tipo 5)
  en el panel.
- Se puede sumar a A cuando A funcione.

## 5. Qué cambiaría en la tienda (para la opción A)

- **Base (migración nueva):**
  - **peso y medidas por producto**, que hoy no existen en `productos`;
    sin ellos la cotización sale mal y llegan cargos de sobrepeso;
  - en `pedidos`, `envia_shipment_id`, `envia_costo_centavos` y `envia_track_url`;
  - una función de admin para guardar la guía (bloqueando el pedido, como
    las demás).
- **Servidor:**
  - `src/lib/envia/` con cotizar, generar, cancelar y su tiempo límite;
  - token **solo del servidor** (`ENVIA_TOKEN`, nunca `NEXT_PUBLIC_`);
  - registros sin datos personales, porque los errores 400 de Envía pueden
    repetir nombre, correo y teléfono del destinatario.
- **Panel:**
  - botones Cotizar, Generar y Cancelar guía, con `verificarAdmin()` en cada
    acción;
  - confirmación antes de generar, porque cuesta dinero;
  - límite por IP o por admin.
- **Correo de envío:** agregar `trackUrl`.
- **Dirección de origen:** la de Javi (dato de `src/config/negocio.ts`;
  domicilio de despacho, **no necesariamente público**).

## 6. Riesgos y cómo cubrirlos

| Riesgo | Cómo cubrirlo |
|---|---|
| Guía doble (se pulsa dos veces o se corta la red y se reintenta) | Si `/ship/generate/` no responde a tiempo, la guía **puede existir y estar cobrada**. Antes de reintentar, consultar las guías del pedido. Bloquear el botón y guardar "generando" en la base (reclamo atómico, como los correos). |
| Error disfrazado de éxito (HTTP 200 con `meta: error`) | Revisar `meta` y que existan `trackingNumber` y `label`. |
| Cargos por sobrepeso días después | Peso y medidas reales por producto; webhook tipo 5 o revisión periódica; avisar en el panel. |
| Saldo insuficiente | Mensaje claro en el panel; no reintentar. |
| CP sin cobertura o zona extendida | Revisar la cobertura al cotizar; Javi decide (otra paquetería o contactar al cliente). |
| Envía caído | La opción A no bloquea ventas: Javi hace la guía a mano como hoy. |
| Token filtrado (alguien genera guías con el saldo de Javi) | Token solo en Vercel; rotarlo si se sospecha; saldo bajo y recargas pequeñas. |
| Webhook falso | Verificar la firma HMAC; nunca registrar las cabeceras `Authorization` ni `X-Webhook-Signature`. |
| Privacidad | Nombre, teléfono y dirección del cliente se comparten con Envía y la paquetería. Actualizar el **Aviso de privacidad** (encargados: Envía y paqueterías) **antes** de usarlo. Política de datos de Envía: **NO DOCUMENTADA** en lo leído. |
| Contradicciones de la documentación (tiempo de espera del webhook, ruta de prueba, alta de webhooks por API o solo por panel) | Probar en sandbox antes de decidir. |

## 7. Preguntas para Envía (antes de programar)

1. ¿La API tiene costo aparte del precio de cada guía? ¿Hay requisitos de
   volumen?
2. ¿Plazo para cancelar una guía y recuperar el saldo, por paquetería?
3. Reglas y montos de sobrepeso, zona extendida y seguro.
4. Límite de peticiones de la API.
5. ¿Los webhooks se dan de alta por API o solo en el panel?
6. Qué datos personales guardan, por cuánto tiempo, y su aviso de privacidad
   o contrato de encargado.
7. ¿Factura del saldo (CFDI) a nombre de Javi?

## 8. Pasos sugeridos (cuando se apruebe la fase 2)

1. Javi crea la cuenta de **sandbox** y responde las preguntas de arriba.
2. Agregar peso y medidas a los productos (migración, más un campo en el
   panel).
3. Opción A en sandbox, con pruebas locales con `fetch` falso (como las de
   Mercado Pago).
4. Prueba real en sandbox: cotizar, generar, cancelar.
5. Actualizar el Aviso de privacidad.
6. Producción con saldo pequeño; comparar el costo real contra la tarifa fija
   durante un mes.
7. Después, decidir C (webhooks) y B (checkout).

## Fuentes

- https://docs.envia.com/docs/getting-started
- https://docs.envia.com/docs/authentication
- https://docs.envia.com/docs/core-workflow
- https://docs.envia.com/docs/webhooks
- https://docs.envia.com/docs/faqs
- https://docs.envia.com/docs/errors-shipping-api
- https://docs.envia.com/reference/cancel-shipment
- https://docs.envia.com/docs/production-checklist
- https://www.tiendanube.com/blog/mx/cual-es-la-paqueteria-mas-barata-en-mexico/ (ejemplo de precio)
