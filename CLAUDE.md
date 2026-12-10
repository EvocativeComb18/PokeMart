# Proyecto: Tienda de cartas Pokémon (fase 1)

## Qué es
Tienda en línea de un solo vendedor (cliente: Javi). Estilo Apple: fondo oscuro, cartas al frente. Sitio en español (MX), moneda MXN.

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
- Paso 5 terminado en la rama `paso5-pedidos` (falta que Fernando lo pruebe y haga merge a main): pedidos y pago con Mercado Pago Checkout Pro.
  - Base: `0003_pedidos.sql` (corrida en desarrollo, pruebas OK) con `pedidos` y `pedido_items` (precios congelados), stock atómico (`crear_pedido`), liberación perezosa de vencidos, `confirmar_pago` idempotente y RLS (solo admins leen; nadie escribe directo; service_role solo lee y ejecuta las funciones). `0004_confirmar_pago_reversos.sql` está escrita y revisada por correr: marca a revisión los pagos reembolsados, con contracargo o cancelados. Pruebas SQL con rollback en `supabase/pruebas/0003_pedidos_prueba.sql` (las 14 requieren la 0004).
  - Servidor: única llave secreta en `src/lib/supabase/servicio.ts` (server-only), usada solo por `src/lib/pedidos/pedidos.ts`. Errores registrados solo con código e ids (`src/lib/registro.ts`).
  - Flujo: /carrito → /checkout (Server Action `crearPedidoYPagar`) → checkout de Mercado Pago → /checkout/resultado (consulta el pago en la API; nunca confía en la URL). Webhook en /api/mercadopago/webhook (firma x-signature, consulta del pago, idempotente).
  - Probado sin base real ni Mercado Pago real (scripts locales con firmas de prueba y dependencias falsas). Falta la prueba real con URL pública.

## Pendientes antes de lanzar
### Requisitos de lanzamiento
- **Límite de peticiones por IP** en el checkout (`crearPedidoYPagar`), en `cotizarCarrito` y en /checkout/resultado (cada visita consulta a Mercado Pago). Es requisito para lanzar: el límite de 2 pedidos sin pagar por correo y por teléfono no frena bots (pueden inventar correos y teléfonos y apartar todo el stock).
- **Pruebas reales con URL pública** (despliegue de vista previa en Vercel o túnel), con credenciales de PRUEBA:
  - que llegue el webhook real y su firma coincida (el formato del texto firmado se tomó del SDK oficial de Node, no de la documentación web);
  - si el aviso que llega por `notification_url` viene firmado (si no, el webhook lo rechaza con 401 y el pago solo se confirma por la página de resultado);
  - pago aprobado con tarjeta de prueba de punta a punta; pago rechazado; preferencia vencida;
  - que Mercado Pago acepte `expiration_date_to` en formato ISO con "Z" y que funcione `auto_return`.
- Correr `0004_confirmar_pago_reversos.sql` en desarrollo (y después en producción con las demás migraciones) y volver a correr el script de pruebas.
- **Correos de pedido** (confirmación de pago y aviso de envío): parte del alcance de la fase 1, aún no hechos.
- **Páginas legales** /terminos y /privacidad: el checkout ya las enlaza y hoy dan 404. El Aviso de privacidad debe decir qué datos se guardan en `pedidos` (nombre, correo, teléfono, dirección), para qué y por cuánto tiempo.
- Producción: access token y clave de webhooks de PRODUCCIÓN de Mercado Pago, llave secreta del proyecto de producción de Supabase y `NEXT_PUBLIC_SITE_URL` con https.

### Panel admin
- Necesitará funciones con verificación `is_admin()` (security definer) para marcar pedidos como enviados (`estado = 'enviado'`, `enviado_en`) y para gestionar `requiere_revision` / `motivo_revision` (monto distinto, pagado sin stock, pago duplicado, pago revertido). Hoy nadie puede escribir directo en `pedidos`.
- Borrado de productos: `pedido_items` usa `on delete restrict`, así que un producto con ventas no se puede borrar. El panel debe mostrarlo y ofrecer solo ocultarlo (`activa = false`).
- Mostrar cada producto como "Borrador" (`activa = false`) o "Publicado" (`activa = true`). Los productos nuevos empiezan como borrador.

### Confirmar con Javi
- Precio e idioma de los productos reales (`reales.ts`, marcados con `// PRECIO PROVISIONAL` y `// IDIOMA POR CONFIRMAR`). En desarrollo ya están cargados con esos valores provisionales; corregirlos ahí y confirmarlos antes de cargarlos en producción.
- Tarifa de envío (`src/lib/envio.ts`, `// TARIFA PROVISIONAL, CONFIRMAR CON JAVI`).
- Máximo de piezas por producto por compra: 10 (`src/lib/carrito/reglas.ts`, `// LÍMITE PROVISIONAL, CONFIRMAR CON JAVI`). También está en `crear_pedido` (`c_max_por_producto`): si cambia, cambiar los dos.
- Vigencia del pedido sin pagar: 30 minutos (`src/lib/pedidos/reglas.ts`, `// VIGENCIA PROVISIONAL`).
- Excluir pagos en efectivo y en cajero (OXXO, etc.) (`EXCLUIR_PAGOS_DIFERIDOS` en `src/lib/pedidos/reglas.ts`): se aprueban después de que el pedido vence.

### Técnicos
- Datos de ejemplo (`src/lib/catalogo/ejemplo.ts`): solo en el proyecto de desarrollo, marcados con [EJEMPLO], y se borran antes de producción (`delete from public.productos where descripcion like '[EJEMPLO]%';`). Nunca correr el INSERT de ejemplos en producción. Hay un candado que da error si la fuente es `local` en la producción de Vercel (solo con `VERCEL_ENV=production`). Con pedidos de prueba que los usen, el delete fallará por `on delete restrict`: habrá que ocultarlos o borrar antes esos pedidos de prueba.
- Liberación perezosa de pedidos vencidos: ocurre al crear pedidos, en el webhook y en la página de resultado. Si nadie compra, el catálogo puede mostrar "Agotado" un rato de más. Mejora opcional: `pg_cron` (incluido en Supabase) cada 5 minutos.
- Posible deadlock raro entre `liberar_pedidos_vencidos` y `crear_pedido` si hay varios pedidos vencidos a la vez (cada uno bloquea productos en orden dentro de su pedido, pero no en un orden global). Postgres cancela una de las dos y el checkout muestra "intenta de nuevo". Mitigación futura: bloquear todos los productos involucrados en un orden global.
- La cotización del carrito no es un compromiso: el pedido recalcula y guarda el precio y el envío de ese momento (ya implementado en `crear_pedido`).
- Paginación real: hoy el catálogo muestra máximo 48 productos.
- Fotos: hoy solo rutas locales en `public/productos/`. Con Supabase Storage, configurar `images.remotePatterns` en `next.config.ts` y aceptar esas URLs en `ProductoImagen`.
- 404 que responde 200: un producto inexistente o inactivo muestra "no disponible" con `noindex`, pero responde HTTP 200 (streaming de Next 16 con cacheComponents). Para un 404 real, revisar el slug en el proxy.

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
