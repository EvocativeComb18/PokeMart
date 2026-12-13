# Propuesta: límite por IP y panel de admin (SIN IMPLEMENTAR)

Escrita el 2026-12-13 para que Fernando la revise. Nada de esto está en el
código todavía.

## Orden propuesto

1. **Límite por IP** (requisito para lanzar).
2. **Panel admin, pedidos:** ver la lista y el detalle (solo lectura).
3. **Panel admin, marcar enviado** y correo de aviso de envío (es del alcance de la fase 1).
4. **Panel admin, revisión:** resolver `requiere_revision`.
5. **Panel admin, productos:** borrador o publicado, editar, ocultar y fotos en Storage.

El orden va del más urgente al menos urgente. El 1 protege el stock de bots.
El 2 al 4 son lo mínimo para atender pedidos reales. El 5 se puede posponer:
mientras tanto, el stock se puede cargar con SQL revisado, como hasta ahora.

---

## 1. Límite de peticiones por IP

### Qué limitar (números iniciales, ajustables)

| Acción | Límite por IP | Por qué |
|---|---|---|
| `crearPedidoYPagar` (crear pedido) | 5 cada 10 min y 20 al día | Aparta stock: es lo que un bot usaría para vaciar la tienda |
| `completarPago` / `cancelarPedido` | 20 cada 10 min | Llaman a la base y a Mercado Pago |
| `cotizarCarrito` | 60 por minuto | Se llama al cambiar cantidades; solo lee |
| /checkout/resultado (consulta a Mercado Pago) | 20 por minuto | Cada visita consulta la API |
| `consultarEstadoPago` (espera automática) | 30 por minuto | Ya tiene un freno de 15 s por pedido en memoria |

### Cómo, sin dependencias nuevas (recomendado)

1. **Migración 0008** con la tabla `limites_ip (clave text, ventana timestamptz, conteo int)` y su llave primaria `(clave, ventana)`.
   - RLS activo y sin permisos directos para nadie.
   - Función `consumir_limite(p_clave, p_max, p_ventana_segundos)` (security definer, solo service_role): suma 1 con un `insert … on conflict do update … returning conteo` atómico y devuelve si todavía cabe.
   - pg_cron borra las ventanas viejas cada hora.
   - Pruebas con rollback.
2. **La IP no se guarda tal cual:** se guarda un HMAC-SHA256 de la IP con una clave nueva del servidor (`LIMITE_IP_SECRETO`), junto con el nombre de la acción. Así la tabla no tiene IPs legibles.
3. **De dónde sale la IP:** en Vercel, del encabezado `x-forwarded-for`, que pone Vercel. En desarrollo no se aplica el límite, o se usa una IP fija.
4. **Una función `limitar(accion)`** en `src/lib/limite.ts` (server-only), que se llama al inicio de cada acción. Si se pasa del límite, responde un mensaje amable: "Demasiados intentos. Espera unos minutos.".
5. **Si la base falla al revisar el límite:**
   - en `crearPedidoYPagar`, se bloquea la petición (protege el stock);
   - en lo demás, se deja pasar y se registra el código.

### Alternativas

- **Reglas de firewall de Vercel:** se configuran en el panel, sin código, pero dependen del plan de Vercel.
- **Upstash Redis:** más rápido, pero es otra cuenta y otra dependencia.

### Riesgos

- **Limpieza:** debe borrar solo ventanas más viejas que la más larga (24 h). Si no, el límite diario se reinicia cada hora.
- **IP falsificable:** fuera de Vercel (túnel, `next dev`), el cliente puede inventar `x-forwarded-for`. En Vercel, usar la IP que pone Vercel (`x-real-ip` o el primer valor de `x-forwarded-for`).
- **/checkout/resultado** es una página con streaming: ahí no se puede responder 429. El límite debe ir en el proxy o mostrarse como mensaje en la página.
- **Crecimiento de la tabla:** un atacante con muchas IPs puede llenarla de filas. La limpieza horaria y una llave corta lo contienen.
- **IP compartida:** en México muchos celulares salen a internet por la misma IP. Con límites bajos, se bloquearía a clientes reales. Por eso los números de la tabla son generosos y conviene revisarlos con datos reales.
- **IPv6:** una persona puede cambiar de IP fácilmente. Conviene agrupar por bloque `/64`.
- **El HMAC de la IP sigue siendo un dato personal:** hay que mencionarlo en el Aviso de privacidad y borrarlo pronto (la limpieza horaria lo hace).
- **No frena a quien tiene muchas IPs.** Es un freno, no una garantía. Junto con el límite de 2 pedidos sin pagar por correo y teléfono, sube bastante el costo de un ataque.

---

## 2 a 5. Panel de admin

Lo que ya existe:
- `/admin` protegido con `requireAdmin()` y la tabla `admins`.
- RLS: solo los admins leen `pedidos` y `pedido_items`, y nadie escribe directo.
- `productos` ya tiene políticas de admin para insertar, editar y borrar.

### 2. Pedidos: lista y detalle (solo lectura)
- `/admin/pedidos`: lista con número, fecha, estado, total y "en revisión". Filtros por estado y paginación.
- `/admin/pedidos/[id]`: detalle con los datos de envío, porque Javi los necesita para enviar.
- Se lee con el **cliente de la sesión del admin** (no con la llave secreta), así que RLS sigue decidiendo quién ve qué.
- Nada se registra en logs: los datos personales solo se muestran en pantalla.

### 3. Marcar como enviado + correo de envío
- **Migración 0009:** `marcar_enviado(p_pedido, p_paqueteria, p_guia)`, security definer, que verifica `is_admin()`:
  - solo pasa de `pagado` a `enviado`, sin revisión pendiente;
  - llena `enviado_en`;
  - guarda la paquetería y el número de guía como texto, escrito a mano (las guías automáticas están fuera del alcance).
- **Correo "tu pedido va en camino":** con el mismo mecanismo de reclamo y marca del correo de pago. Columnas `correo_envio_*`.
- **Pantalla:** botón con confirmación ("¿Marcar el pedido #N como enviado?"), porque no se puede deshacer desde la tienda.

### 4. Revisión
- `resolver_revision(p_pedido, p_nota)` con `is_admin()`: quita `requiere_revision` y guarda una nota corta, quién resolvió y cuándo.
- **Ayuda en pantalla** según el motivo:
  - monto distinto;
  - pagado sin stock;
  - pago duplicado;
  - orden distinta;
  - pago revertido.

  Cada motivo trae un texto de qué hacer. Los reembolsos se hacen en Mercado Pago, no en la tienda.
- **Auditoría:** tabla `pedidos_eventos` (quién, qué y cuándo) para los cambios hechos por admins.

### 5. Productos
- **Lista con estado:** "Borrador" (`activa = false`) o "Publicado". Los nuevos empiezan en borrador.
- **Crear y editar** con las mismas validaciones del catálogo (slug, precio en centavos, stock ≥ 0, tipo, estado, idioma).
- **Borrar:** solo productos sin ventas. Si tiene ventas, `on delete restrict` lo impide: se ofrece solo **ocultar**.
- **Fotos en Supabase Storage:**
  - bucket público solo de lectura y escritura solo para admins;
  - validar tipo y tamaño al subir;
  - `images.remotePatterns` en `next.config.ts`;
  - aceptar esas URLs en `ProductoImagen`.

### Derechos ARCO y depuración (falta en el plan original)
- El Aviso de privacidad ofrece "cancelar" datos. Hoy nadie puede escribir en `pedidos`, y `pedido_items` impide borrar productos con ventas.
- Agregar `anonimizar_pedido(p_pedido)` con `is_admin()`: cambia nombre, correo, teléfono y dirección por valores anónimos, sin borrar la fila (los montos se conservan para la contabilidad).
- Agregar una tarea de pg_cron que anonimice los pedidos cancelados o no pagados después del plazo que decida Javi.

### Riesgos del panel
- **Seguridad de la cuenta de Javi:** un admin ve los datos personales de todos los clientes.
  - Activar la protección de contraseñas filtradas (el asesor de Supabase lo marca hoy).
  - Pensar en MFA para los admins.
- **Errores irreversibles,** como marcar como enviado por accidente: confirmación y auditoría.
- **Concurrencia:** marcar enviado mientras llega un reembolso. Las funciones bloquean el pedido (`for update`), igual que `confirmar_pago`.
- **Editar el stock a mano mientras hay pedidos apartando piezas:** el panel debe cambiar el stock con una función que haga `for update`, en el mismo orden de bloqueo que la 0006. Así no se vuelve a abrir el riesgo de bloqueo cruzado.
- **Fotos:** subir archivos es una puerta de entrada. Hay que validar el tipo, limitar el tamaño y no aceptar SVG.
