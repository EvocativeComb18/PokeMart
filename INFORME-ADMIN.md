# Informe del bloque: panel de admin (paso 7)

Rama `paso7-admin`, creada desde `paso6-experiencia`, con push hecho. Fecha: 2026-12-13.
- Sin producción ni compras.
- No leí `.env.local` ni ninguna clave.
- Sin merge a main.
- La migración 0008 está **escrita, NO aplicada**.

## Archivos para adjuntar

| Archivo | Qué es |
|---|---|
| `PLAN-ADMIN.md` | Plan final: pantallas, tablas y funciones, protección de cada acción, riesgos y diferencias con el plan anterior |
| `supabase/migrations/0008_admin_pedidos_fotos.sql` | Migración de la etapa B (**sin aplicar**) |
| `supabase/pruebas/0008_prueba.sql` | 19 pruebas con rollback de la 0008 (**sin correr**: requieren la 0008) |
| `supabase/pruebas/admin_productos_rls_prueba.sql` | 8 pruebas con rollback: RLS de productos para el panel (**corridas en desarrollo, 8/8 OK**) |
| `pruebas/admin/prueba-guard-admin.ts` | 60 pruebas locales con datos falsos (guards, guardar y validación) |
| `pruebas/correr.cjs` | Corre las pruebas locales: `node pruebas/correr.cjs pruebas/admin/prueba-guard-admin.ts` |

## Commits

| Commit | Qué |
|---|---|
| `90d755e` | PLAN-ADMIN.md |
| `ef214f6` | Etapa A: productos con Borrador/Publicado, guards y pruebas |
| `3ca045a` | Migración 0008 y sus pruebas (sin aplicar) |
| `129a778` | Correcciones de la revisión independiente e INFORME-ADMIN.md |

Lint, typecheck y build pasaron antes de cada commit.

## Qué hace la etapa A

- **Iniciar sesión:** `/login` con correo y contraseña (Supabase Auth). Ya existía; ahora tiene `noindex`.
- **Pantallas:**
  - `/admin` (inicio con contador);
  - `/admin/productos` (todos, borradores o publicados);
  - `/admin/productos/nuevo` (empieza como **Borrador**);
  - `/admin/productos/[id]` (editar, publicar u ocultar).
- **Protección, en capas:**
  1. el proxy manda a `/login` sin sesión;
  2. `requireAdmin()` en el layout **y** en cada página (404 si no es admin);
  3. `verificarAdmin()` **al inicio de la Server Action, antes de leer el formulario**: sin admin responde "No autorizado." y no lee ni escribe nada;
  4. la base decide otra vez: el panel usa la **sesión del usuario** con RLS (solo `is_admin()` inserta, edita y ve borradores). **No usa service_role.**
- **Validación en el servidor** con las mismas reglas que los CHECK de la tabla. Los errores de la base se convierten en mensajes fijos y solo se registra el código.
- **Stock seguro:** la edición se guarda solo si `updated_at` no cambió. Si alguien compró mientras Javi editaba, pide recargar en vez de pisar el descuento.
- **Sin borrar productos** (solo Borrador) y sin enlaces públicos al panel.

## Resultados de pruebas

**Locales, `prueba-guard-admin.ts`: 60/60 OK.** Cubren:
- **Revisión de admin:** sin sesión, token rechazado, Auth caído, sesión sin rol admin, `is_admin` con respuestas raras (`"true"`, `1`, `null`) o con error: todos dan **no admin**. Solo `true` da admin.
- **Sin admin:** crear y editar responden "No autorizado." con **0 escrituras**, y no devuelven pistas de validación.
- **Con admin:**
  - datos inválidos → no escribe;
  - válidos → crea una vez;
  - id o `actualizado_en` manipulados → no escribe;
  - conflicto de stock → pide recargar;
  - slug repetido → error en el campo slug;
  - RLS rechaza → "No autorizado.".
- **Validación:**
  - tipo, estado, rareza, idioma, precio, piezas, slug, fotos (URLs externas, `..`, SVG, más de 8) y largos;
  - "12,50" se rechaza (no se convierte en 1250 pesos);
  - el HTML se guarda como texto (React lo escapa).

**En la base de desarrollo, `admin_productos_rls_prueba.sql`: 8/8 OK** (con rollback; después quedaron 0 restos):
1. anon no puede insertar productos
2. anon no ve borradores
3. usuario sin rol admin no puede insertar
4. usuario sin rol admin no ve ni edita el borrador (0 filas)
5. admin ve borradores
6. admin crea un producto como borrador
7. admin con `updated_at` viejo no guarda (0 filas)
8. admin edita y publica con el `updated_at` actual

**En tu `npm run dev`, sin sesión:**
- `/admin`, `/admin/productos`, `/admin/productos/nuevo` y `/admin/productos/<id>` responden 307 a `/login`;
- `/login` lleva `noindex`;
- la página de inicio no enlaza al panel.

## Hallazgos de la revisión independiente

No encontró fallas de autorización, IDOR, XSS ni filtración de datos en la etapa A.

**Corregidos:**
- **(Medio, 0008) Pedido reembolsado que se podía enviar:** un pedido con reembolso o contracargo, después de "resolver" su revisión, se podía marcar como enviado y recibir el correo "recibimos tu pago". Ahora:
  - `admin_marcar_enviado` exige `mp_estado = 'approved'` (si no, responde `pago_no_aprobado`);
  - `reclamar_correo_pago` también exige `mp_estado = 'approved'`.
- **(Medio, 0004 + 0008) Revisión que se volvía a abrir:** resolver un reembolso no duraba, porque el mismo aviso repetido de Mercado Pago volvía a abrir la revisión. La 0008 ajusta `confirmar_pago`: el mismo aviso ya no la reabre; un reverso distinto (por ejemplo, un contracargo) sí. Pruebas 17 a 19 nuevas en `0008_prueba.sql`.
- **(Bajo) Precio con coma decimal:** "12,50" se convertía en 1250 pesos. Ahora las comas solo se aceptan como separador de miles ("1,299.50").
- **(Bajo) Slug imposible de armar:** si el nombre no da un slug, el mensaje pide escribirlo.
- **(Bajo) Motivo equivocado al fallar la edición:** ahora distingue un error de lectura ("intenta de nuevo"), un permiso negado ("No autorizado.") y un cambio concurrente.
- **(Bajo, 0008) Paquetería con caracteres raros:** ahora solo acepta letras, números, espacio, punto, `&` y guion.

**Pendientes (no corregidos):**
- **Se pierde lo escrito:** con la sesión vencida ("No autorizado.") o con un conflicto de stock, el formulario no conserva lo escrito y hay que recargar. Es a propósito en el primer caso (sin admin no se lee el formulario).
- **Fotos de borradores:** con el bucket público, cualquiera con la URL ve la foto de un producto en borrador. Las URLs no se pueden adivinar fácilmente.
- **Borrar pedidos de prueba:** `pedidos_eventos` usa `on delete restrict`. Antes hay que borrar sus eventos (anotado en CLAUDE.md).
- **SQL sin ejecutar:** la 0008 no se ha corrido nunca. La revisión dice que su SQL es válido y que las pruebas deberían pasar, pero eso solo se confirma al aplicarla en desarrollo.

## Lo que te toca

TE TOCA A TI:
1. **Crear el usuario admin**, si aún no está:
   - Supabase (proyecto de DESARROLLO) → **Authentication** → **Users** → **Add user** → **Create new user**.
   - Correo y contraseña larga. Marca **Auto Confirm User**.
   - Copia el **UID** del usuario.
2. **Darle el rol admin.** En **SQL Editor**, cambia `EL-UID-AQUI` por el UID que copiaste:
   ```sql
   insert into public.admins (user_id) values ('EL-UID-AQUI');
   ```
   En desarrollo ya existe una fila en `admins`. Si ese es tu usuario, sáltate este paso.
3. **Probar el panel:**
   ```
   git fetch && git checkout paso7-admin && npm run dev
   ```
   Abre `http://localhost:3000/login` → entra → `/admin/productos` → crea un producto (queda como Borrador) → edítalo → márcalo como Publicado → revisa que aparezca en `/catalogo`.
4. **Probar con un usuario que NO es admin** (crea otro sin fila en `admins`): `/admin` debe dar 404.
5. **Seguridad de Auth:** en Supabase → Authentication → activa la **protección de contraseñas filtradas** (el asesor la marca) y considera MFA para el admin.
6. **Revisar la 0008** y decirme si la aplico en desarrollo:
   ```
   open supabase/migrations/0008_admin_pedidos_fotos.sql
   ```
   Después de aplicarla corro sus 19 pruebas y escribo el código de la etapa B: fotos, pedidos, enviado con correo y revisión.
