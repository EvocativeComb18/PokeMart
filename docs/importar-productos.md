# Propuesta: importar productos desde un CSV (SIN implementar)

Fecha: 2026-12-17. Estado: **propuesta** para que Fernando y Javi decidan.
Hoy el panel ya tiene búsqueda, filtros (Borradores, Publicados, Pocas piezas)
y "Duplicar producto", que ayudan a cargar productos parecidos uno por uno.
El CSV serviría para cargar **muchos** productos de una vez (por ejemplo, un
lote de cartas sueltas).

## 1. Cómo se usaría

1. En el panel, "Productos → Importar CSV" con una **plantilla para
   descargar** (encabezados y una fila de ejemplo).
2. Javi la llena en Excel, Numbers o Google Sheets y la guarda como CSV
   (UTF-8).
3. Sube el archivo y el panel muestra una **vista previa**: cuántos se crean,
   cuántos se actualizan y cuántos tienen errores, con el error de cada fila.
   **Todavía no se guarda nada.**
4. Si todo está bien, pulsa "Importar". Se guardan **todas las filas o
   ninguna**.
5. Todo lo importado entra como **Borrador**. Las fotos se suben después,
   producto por producto, como hoy.

## 2. Formato

- UTF-8, separado por comas, con encabezado en la primera fila, máximo
  **500 filas** y **1 MB**.
- Precios en pesos con punto decimal (`1299.00`), igual que el formulario del
  panel.

| Columna | Obligatoria | Regla (las mismas del formulario: `src/lib/admin/validar-producto.ts`) |
|---|---|---|
| `slug` | No | Si viene y ya existe, **actualiza** ese producto; si no existe o viene vacío, **crea** uno (el slug sale del nombre). Minúsculas, números y guiones; máximo 120. |
| `tipo` | Sí | `carta_suelta` o `producto_sellado`. |
| `nombre` | Sí | 2 a 120 caracteres. |
| `edicion` | Sí | Texto corto. |
| `rareza` | Solo carta suelta | Vacía en sellados. |
| `estado` | Solo carta suelta | De la lista del formulario (en sellados es "Sellado"). |
| `idioma` | Sí | De la lista del formulario. |
| `precio` | Sí | Mayor que 0, máximo 2 decimales. |
| `cantidad` | Sí | Entero de 0 a 1,000,000. |
| `descripcion` | No | Máximo 2000 caracteres; se guarda como texto (nunca HTML). |

**No hay columna de fotos ni de "publicado":** las fotos van por el panel (se
revisa cada archivo) y publicar es una decisión de Javi producto por
producto.

## 3. Validaciones (todas en el servidor)

1. **Admin primero:** `verificarAdmin()` antes de leer el archivo, y RLS de
   la base vuelve a exigir admin al escribir (sesión del admin, nunca la
   llave secreta).
2. **Archivo:**
   - tamaño máximo antes de leerlo;
   - que sea texto UTF-8 (sin bytes nulos);
   - encabezados exactos (ni de más ni de menos), con un mensaje claro si
     faltan o sobran;
   - lector de CSV que respete comillas y saltos de línea dentro de una
     celda.
3. **Cada fila:** con `validarProducto` (el mismo código del formulario),
   para que el CSV no pueda guardar nada que el formulario rechazaría.
4. **Entre filas:**
   - slugs repetidos dentro del archivo: error en las dos filas;
   - slug que choca con otro producto existente: error.
5. **Actualizar:**
   - NO toca `fotos` ni `activa`;
   - si el producto tiene **pedidos sin pagar**, no se cambia su `cantidad`
     (la base la está moviendo): se avisa en la vista previa.
6. **Todo o nada:** una función de la base (`admin_importar_productos(jsonb)`,
   con `is_admin()` por dentro) que valida otra vez, bloquea los productos
   que actualiza **en orden por id** (regla de la 0006 para no chocar con
   `crear_pedido`) e inserta o actualiza en una sola transacción. Requiere
   una **migración nueva**.
7. **Registro:** solo cuántas filas se crearon, actualizaron o fallaron, y el
   id del admin. Nunca el contenido del archivo.

## 4. Riesgos

| Riesgo | Cómo cubrirlo |
|---|---|
| **Fórmulas al abrir en Excel** ("CSV injection"): si algún día se **exporta** un CSV, una celda que empiece con `=`, `+`, `-` o `@` puede ejecutarse en Excel. | Al importar se guarda como texto (React lo escapa al mostrarlo). Si se agrega exportar, anteponer `'` a esas celdas. |
| Excel cambia el formato: acentos rotos (no UTF-8), precios con coma (`1.299,00`), ceros a la izquierda quitados, fechas inventadas. | Exigir UTF-8 y mostrar el error claro; la vista previa enseña los valores **tal como se leyeron** antes de guardar. |
| Actualizar por error muchos precios o cantidades. | Vista previa con lo que cambia (antes y después) y confirmación; todo entra como borrador si es nuevo. |
| Pisar el stock mientras se vende. | No cambiar `cantidad` de productos con pedidos pendientes; bloqueo en orden por id. |
| Archivo enorme que tumbe el servidor. | Límite de tamaño y filas antes de procesar, y un límite de peticiones por admin. |
| Productos duplicados por slugs vacíos. | Vista previa que avise de nombres repetidos contra el catálogo. |
| Subirlo por la ruta equivocada (Server Action con límite de 128 KB). | Igual que las fotos: un Route Handler solo admin (mismo origen, admin y tamaño antes de leer). |

## 5. Esfuerzo y orden sugerido

1. Plantilla CSV y lector con pruebas locales (filas buenas, malas y raras).
2. Vista previa sin guardar.
3. Migración con `admin_importar_productos` y sus pruebas SQL (con rollback,
   como las demás).
4. Botón "Importar" y prueba real en desarrollo con 20 a 50 productos de
   ejemplo.

Estimado: 1 a 2 bloques de trabajo. **Decisión pendiente:**
- ¿se necesita ya, o basta con Duplicar mientras el catálogo sea pequeño?
- ¿se permite actualizar desde el CSV, o solo crear?
