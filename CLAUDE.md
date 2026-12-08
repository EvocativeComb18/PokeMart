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
- Paso 4 terminado en la rama `paso4-carrito` (falta que Fernando lo pruebe y haga merge a main): carrito en el navegador (localStorage, solo ids y cantidades), botón "Agregar al carrito" en el detalle, página /carrito y contador en la barra. Precios, subtotal, envío y total los calcula el servidor (`src/lib/carrito/cotizar.ts`, Server Action `cotizarCarrito`) con precio y stock actuales de Supabase. Sin pago todavía.

## Pendientes antes de lanzar
- Los datos de ejemplo (`src/lib/catalogo/ejemplo.ts`) solo se cargan en el proyecto de desarrollo, marcados con [EJEMPLO], y se borran antes de producción (`delete from public.productos where descripcion like '[EJEMPLO]%';`). Nunca correr el INSERT de ejemplos en el proyecto de producción. Hay un candado que da error si la fuente es `local` en la producción de Vercel (solo se activa con `VERCEL_ENV=production`, no en builds locales).
- Confirmar con Javi el precio y el idioma de los productos reales (`reales.ts`, marcados con `// PRECIO PROVISIONAL` y `// IDIOMA POR CONFIRMAR`) En desarrollo ya están cargados con esos valores provisionales; corregirlos ahí y confirmarlos antes de cargarlos en producción.
- Paginación real: hoy el catálogo muestra máximo 48 productos; con más de 48, los demás no se ven.
- Fotos: hoy solo se aceptan rutas locales en `public/productos/`. Cuando se conecte Supabase Storage, configurar `images.remotePatterns` en `next.config.ts` y aceptar esas URLs en `ProductoImagen`.
- Cuando existan pedidos: ocultar productos con `activa = false` en lugar de borrarlos, para no romper el historial de pedidos.
- 404 que responde 200: hoy un producto inexistente o inactivo muestra la pantalla de "no disponible" con `noindex`, pero responde HTTP 200 (así funciona el streaming de Next 16 con cacheComponents). Si se quiere un 404 real, hay que revisar el slug en el proxy.
- Panel admin: mostrar cada producto como "Borrador" (`activa = false`) o "Publicado" (`activa = true`). Los productos nuevos empiezan como borrador.
- Confirmar con Javi la tarifa de envío (`src/lib/envio.ts`, marcada `// TARIFA PROVISIONAL, CONFIRMAR CON JAVI`) y el máximo de piezas por producto por compra (`src/lib/carrito/reglas.ts`, marcado `// LÍMITE PROVISIONAL, CONFIRMAR CON JAVI`).
- La cotización del carrito no es un compromiso: al crear el pedido se recalculan en el servidor el precio y el envío, y se guardan en el pedido los de ese momento (si el precio cambia después, el pedido conserva el que se cobró).
- La Server Action `cotizarCarrito` (`src/app/carrito/acciones.ts`) es pública y cada llamada consulta Supabase: necesita un límite de peticiones antes de lanzar.
- Al crear pedidos, descontar el stock de forma atómica (en una sola operación en la base de datos, que falle si no alcanza la cantidad) para no vender de más cuando dos personas compran al mismo tiempo.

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
