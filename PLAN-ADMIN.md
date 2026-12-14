# Plan del panel de admin (paso 7)

Rama `paso7-admin`, creada desde `paso6-experiencia`. Escrito el 2026-12-13.
Parte de `docs/plan-limite-ip-y-admin.md` sin repetirlo: aquí está el plan
final, en el orden que pidió Fernando.

## Diferencias con `docs/plan-limite-ip-y-admin.md`

| Antes | Ahora | Por qué |
|---|---|---|
| Orden: límite por IP → pedidos → enviado → revisión → productos | **Orden: productos (borrador/publicado) → fotos → pedidos y enviado con correo → revisión → límite por IP antes de lanzar** | Javi necesita cargar su inventario cuanto antes |
| Productos se editarían con funciones nuevas | Productos se editan **con la sesión del admin y las políticas RLS que ya existen en 0002** (insertar y editar solo `is_admin()`) | Ya están probadas; no hace falta otra migración para la etapa A |
| Stock editable sin más | El stock se guarda **solo si el producto no cambió mientras se editaba** (se compara `updated_at`) | Si alguien compra mientras Javi edita, no se pisa el descuento del pedido |
| Borrar productos | **No se borra en el panel**: solo "Borrador" (oculto) | Los productos con ventas no se pueden borrar (`on delete restrict`) y un borrado sin ventas no hace falta todavía |
| Correo de envío y anonimizar pedidos, sin migración | La **0008** prepara envío, revisión, eventos, contadores, fotos y el reclamo del correo de envío; anonimizar queda para la 0009 | Para no mezclar demasiado en una migración |

## Cómo se protege TODO el panel (aplica a cada etapa)

1. **Proxy:** sin sesión, `/admin/...` manda a `/login`. Es solo un filtro rápido; no decide quién es admin.
2. **Layout de `/admin`:** `requireAdmin()` revisa la sesión con Supabase Auth (`getUser()`, que pregunta al servidor) y `is_admin()` en la base. Si no es admin, responde 404 y no muestra que el panel existe.
3. **Cada página** vuelve a llamar `requireAdmin()`. Next genera layout y página en paralelo, así que el layout solo no basta.
4. **Cada Server Action** llama `verificarAdmin()` antes de leer el formulario. Sin admin, responde "No autorizado." sin tocar nada. Nunca se confía en el layout.
5. **La base vuelve a decidir:**
   - el panel usa el cliente con la **sesión del usuario** (llave pública + cookie), así que RLS aplica;
   - las acciones sobre pedidos usan funciones `security definer` que llaman `is_admin()` por dentro;
   - el cliente `service_role` NO se usa en el panel. Solo el correo de envío lo usará, igual que el de pago.
6. **Validación en el servidor:** cada campo se revisa contra las mismas reglas de los CHECK de la tabla. Los errores de la base se traducen a mensajes fijos y solo se registra el código.
7. **Sin indexación:** `noindex` en `/admin` y `/login`; no hay enlaces públicos al panel.
8. **XSS:** React escapa todo el texto. No se usa `dangerouslySetInnerHTML`. Las fotos solo se aceptan con rutas o URLs que pasan una regla estricta.
9. **Datos de clientes:** solo se muestran en pantalla a admins y nunca van a los registros.
10. **IDOR:** hay un solo rol con acceso (admin) y puede ver todo, a propósito. Los ids del formulario se validan como uuid y RLS o la función vuelven a revisar que quien pide sea admin.

## ETAPA A — productos (implementada en esta rama)

**Pantallas**
- `/login` (ya existía): correo y contraseña con Supabase Auth. Ahora con `noindex`.
- `/admin`: inicio con enlaces y contador de productos borrador/publicados.
- `/admin/productos`: lista de TODOS los productos (también borradores):
  - nombre, tipo, precio, piezas y estado **Borrador / Publicado**;
  - filtros simples por estado.
- `/admin/productos/nuevo`: crear. Empieza como **Borrador**.
- `/admin/productos/[id]`: editar todo y publicar u ocultar.

**Campos (iguales a la tabla `productos`)**
- nombre, slug (si se deja vacío se arma con el nombre), tipo, edición;
- rareza (solo carta suelta), estado (carta suelta: Mint, Near Mint, Excelente o Jugada; sellado: "Sellado" fijo), idioma;
- precio en pesos (se guarda en centavos), piezas disponibles, descripción;
- fotos (por ahora rutas locales `/productos/...`; en la etapa B, Storage);
- publicado sí/no (`activa`).

**Tablas y funciones nuevas:** ninguna. Usa las políticas de `0002_productos.sql`.

**Riesgos y cómo se cubren**
- **Editar el stock mientras alguien compra:** se guarda solo si `updated_at` no cambió. Si cambió, el panel dice "El producto cambió mientras lo editabas; recarga".
- **Cambiar el slug de un producto publicado** rompe los enlaces viejos: el formulario lo advierte.
- **Publicar algo incompleto:** las validaciones exigen los mismos datos que la base.
- **Sesión robada del admin:** activar la protección de contraseñas filtradas en Supabase y considerar MFA. Esto le toca a Fernando.

## ETAPA B — HECHA (2026-12-14)

La 0008 está **aplicada en desarrollo** (SQL idéntico al archivo; su
encabezado todavía dice "NO APLICADA" y no se cambió, para que el archivo siga
siendo idéntico a lo aplicado). Pruebas: `supabase/pruebas/0008_prueba.sql`
(26/26 OK) y `pruebas/admin/prueba-etapa-b.ts` (52 locales). Diferencias con
lo planeado: fotos de hasta **4 MB** (Vercel corta las peticiones en 4.5 MB;
el bucket acepta 5), las fotos se suben y quitan aparte (el formulario
principal ya no las edita), "Por enviar" exige pago aprobado, botón para
reenviar el correo de envío, `admin_corregir_guia` y el correo de envío sin
enlace a la página de pago.

### B1. Fotos en Supabase Storage
- Bucket `productos`: público para leer por URL, 5 MB máximo, solo JPG, PNG, WebP o AVIF (sin SVG).
- Políticas en `storage.objects`:
  - subir, cambiar y borrar: solo `is_admin()`;
  - listar: solo admin. El público no puede listar archivos; solo abre las URLs.
- Código (después):
  - `images.remotePatterns` en `next.config.ts` con la ruta exacta `https://<proyecto>.supabase.co/storage/v1/object/public/productos/**`;
  - aceptar esas URLs en `ProductoImagen`;
  - subir desde el formulario con la sesión del admin, revisando tipo y tamaño también en el servidor.

### B2. Pedidos: lista y detalle
- `/admin/pedidos`: número, fecha, estado, total, "en revisión" y filtros. Se lee con la sesión del admin (RLS ya deja leer solo a admins).
- `/admin/pedidos/[id]`: productos, total, datos de envío (los necesita Javi), estado de Mercado Pago y eventos.

### B3. Marcar como enviado + correo de envío
- Función `admin_marcar_enviado(pedido, paqueteria, guia)`:
  - `security definer` con `is_admin()` por dentro;
  - solo pasa de `pagado` (sin revisión) a `enviado`;
  - guarda la paquetería y la guía como texto, sin guías automáticas;
  - deja un evento en `pedidos_eventos`.
- Correo "tu pedido va en camino": mismo mecanismo que el de pago (reclamar → enviar con llave de idempotencia → marcar o liberar), con columnas `correo_envio_*` y funciones solo para `service_role`.
- Pantalla: confirmación antes de marcar ("¿Marcar el pedido #N como enviado?").

### B4. Resolver pedidos en revisión
- `admin_resolver_revision(pedido, nota)`:
  - quita `requiere_revision`;
  - guarda quién resolvió, cuándo y una nota;
  - conserva el `motivo_revision` original en el evento.
- La pantalla explica qué hacer con cada motivo. Los reembolsos se hacen en Mercado Pago.

### B5. Contadores
- `admin_contadores()`: pedidos por estado, en revisión y pagados sin enviar, y productos borrador/publicados. Solo admin.

**Tablas nuevas en la 0008:** `pedidos_eventos` (historial de acciones de admin), más columnas en `pedidos`:
- `paqueteria`, `guia`;
- `revision_resuelta_en`, `revision_resuelta_por`, `nota_revision`;
- `correo_envio_reclamado_en`, `correo_envio_enviado_en`.

**Riesgos de la etapa B**
- **Marcar enviado por error:** confirmación y evento. Deshacerlo no está previsto; se haría con SQL revisado.
- **Concurrencia con un reembolso:** la función bloquea el pedido (`for update`), igual que `confirmar_pago`. No toca productos, así que no cambia el orden de bloqueo de la 0006.
- **Subir archivos:** sin SVG, 5 MB como máximo, tipo revisado en el bucket y en el servidor.
- **Revisión que "regresa":** RESUELTO en la 0008 (el mismo aviso de reverso repetido ya no reabre la revisión; uno distinto sí).
- **Pendientes conocidos:** `admin_contadores` (SQL) cuenta "por enviar" sin mirar `mp_estado` (el panel lo corrige contando aparte; arreglarlo en una 0009); `bodySizeLimit` de 4.5 MB aplica a todas las Server Actions, también las públicas (se resuelve con el límite por IP o subiendo fotos con URL firmada); un archivo "políglota" con encabezado de imagen válido se acepta (solo lo puede subir un admin y se sirve como imagen desde el dominio de Supabase; opción futura: volver a codificar la imagen).
- **Datos personales en pantalla:** solo admin; nada a los registros.

## Después (antes de lanzar)
- **Límite por IP:** tal como está en `docs/plan-limite-ip-y-admin.md`, con sus riesgos.
- **0009:** `anonimizar_pedido` y depuración programada (derechos ARCO).
