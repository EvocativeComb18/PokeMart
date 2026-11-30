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
- Paso 3 en curso: catálogo público (/catalogo y /catalogo/[slug]) con filtros, búsqueda y orden. Usa datos de ejemplo (fuente `local`). La migración `0002_productos.sql` está escrita, pero falta revisarla y correrla en el proyecto de desarrollo.

## Pendientes antes de lanzar
- Cambiar la fuente de datos del catálogo de `local` a `supabase` en `src/lib/catalogo/index.ts`.
- Los datos de ejemplo (`src/lib/catalogo/ejemplo.ts`) NUNCA deben salir a producción. Hay un candado que da error si la fuente es `local` en la producción de Vercel.
- Probar `supabase.ts` contra la base real después de correr `0002_productos.sql` y antes de dejar Supabase como fuente definitiva.
- Paginación real: hoy el catálogo muestra máximo 48 productos; con más de 48, los demás no se ven.
- Fotos: configurar `images.remotePatterns` en `next.config.ts` cuando se conecte Supabase Storage (y pasar `ProductoImagen` a `next/image`).
- Cuando existan pedidos: ocultar productos con `activa = false` en lugar de borrarlos, para no romper el historial de pedidos.
- 404 de productos: hoy un producto inexistente o inactivo muestra la pantalla de "no disponible" con `noindex`, pero responde HTTP 200 (así funciona el streaming de Next 16 con cacheComponents). Si se quiere un 404 real, hay que revisar el slug en el proxy.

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
