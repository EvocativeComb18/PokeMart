# Cómo cargar el catálogo (guía para Javi)

Todo se hace en **/admin/productos** con tu usuario de administrador. Cada
producto nuevo empieza como **Borrador**: los clientes no lo ven hasta que lo
marcas **Publicado**.

## Paso a paso

1. **Productos → Nuevo producto.** Llena los campos (tabla de abajo) y guarda.
2. Se abre la página del producto: **sube las fotos**. La primera es la que
   sale en el catálogo.
3. Revisa todo y marca **Publicado**. Guarda.
4. Para cargar algo parecido más rápido: en un producto ya guardado, pulsa
   **Duplicar producto**. Crea un borrador con los mismos datos, **sin fotos**:
   cambia lo que sea distinto, sube sus fotos y publícalo.
5. Para buscar: escribe el nombre arriba de la lista (no importan los
   acentos). Con el filtro **Pocas piezas** ves lo que tiene 3 o menos.

## Campos

| Campo | Qué poner | Reglas |
|---|---|---|
| Tipo | **Carta suelta** o **Producto sellado** | Obligatorio. |
| Nombre | Como lo buscaría un cliente. Ejemplos: "Charizard ex", "Caja de Entrenador Élite Mega Evolution". | Hasta 120 caracteres. |
| Slug | Déjalo vacío: se arma solo con el nombre. | Solo minúsculas, números y guiones. No se puede repetir. |
| Edición | La expansión o colección. Ejemplos: "151", "Mega Evolution". | Hasta 120 caracteres. |
| Rareza | **Solo cartas sueltas.** Ejemplos: "Común", "Ultra Rara". | Hasta 60 caracteres. En sellados se ignora. |
| Estado | **Solo cartas sueltas:** Mint, Near Mint, Excelente o Jugada. | Los sellados quedan como "Sellado" solos. |
| Idioma | Español, Inglés, Japonés u Otro. | Obligatorio. |
| Precio | En pesos, con punto para los centavos: `1299` o `1299.50`. | Mayor que 0. Sin comas ni signo de pesos. |
| Piezas | Cuántas tienes para vender. | Número entero, de 0 a 100,000. Con 0 sale como agotado. |
| Descripción | Texto tuyo (ver reglas abajo). | Hasta 2000 caracteres. Solo texto: no se aceptan formatos ni enlaces. |
| Publicado | Márcalo cuando todo esté revisado. | Sin marcar = Borrador. |

## Fotos

- **Formatos:** JPG, PNG, WebP o AVIF, de **hasta 4 MB** cada una, y máximo
  8 fotos por producto.
- **iPhone:** las fotos HEIC no se aceptan. En la cámara del iPhone activa
  **Ajustes → Cámara → Formatos → Más compatible**, o exporta la foto como
  JPG.
- **Si pesa más de 4 MB,** redúcela antes. Por ejemplo, en la Mac: abre la
  foto en Vista Previa → **Herramientas → Ajustar tamaño** → 2000 px del lado
  más largo.
- **Toma tus propias fotos** del producto, con fondo liso y buena luz. En las
  cartas sueltas, foto del frente y del reverso. Si alguna foto es "de
  referencia" y no de la pieza exacta, dilo en la descripción. Los Términos
  todavía tienen pendiente cómo se avisa eso.
- **No uses imágenes de otras tiendas, de internet ni arte oficial:** puede
  haber problemas de derechos de autor.

## Reglas para las descripciones

- **Escríbelas tú:** no copies textos de otras tiendas ni de páginas
  oficiales.
- **Di lo que es,** sin exagerar. Nada de "100% original garantizado" si no lo
  puedes comprobar, ni "inversión segura".
- **No uses logotipos ni frases que hagan creer que la tienda es oficial** de
  Pokémon o Nintendo. Basta con el nombre del producto para describirlo.
- **En sellados:** di qué trae la caja (por ejemplo, número de sobres) y si el
  plástico está intacto.
- **Sin datos personales** ni enlaces a redes sociales o WhatsApp en la
  descripción. El contacto ya está en el pie de la página.

## Cómo describir la condición de una carta suelta

Elige el **Estado** más bajo que le corresponda, y en la descripción cuenta
los detalles que se vean en las fotos:

| Estado | Cómo se ve |
|---|---|
| **Mint** | Como recién sacada del sobre: sin rayones, esquinas y orillas perfectas, centrado bueno. |
| **Near Mint** | Casi perfecta: algún detalle mínimo que solo se nota de cerca (por ejemplo, una marca diminuta en una orilla). |
| **Excelente** | Poco uso: pequeñas marcas en orillas o esquinas, o rayones leves que se ven a contraluz. |
| **Jugada** | Uso visible: esquinas gastadas, rayones o marcas claras. Sin dobleces que la rompan. |

Ejemplo de descripción: *"Near Mint. Esquina inferior derecha con una marca
mínima (ver foto 3). Centrado 60/40. Se envía en funda y toploader."*

Si dudas entre dos estados, **elige el más bajo**: evita devoluciones.

## Plantilla para preparar el catálogo en una hoja de cálculo

Sirve para tener todo listo antes de capturarlo en el panel. La tienda
**todavía no importa archivos**: hay que capturarlos uno por uno, con ayuda de
"Duplicar". Columnas, en este orden:

| tipo | nombre | edicion | rareza | estado | idioma | precio | piezas | descripcion | fotos (nombres de archivo en tu computadora) |
|---|---|---|---|---|---|---|---|---|---|
| carta_suelta | Charizard ex | 151 | Ultra Rara | Near Mint | Español | 1299.00 | 1 | Near Mint. … | charizard-frente.jpg, charizard-reverso.jpg |
| producto_sellado | Caja de Entrenador Élite Mega Evolution | Mega Evolution | | Sellado | Español | 1899.00 | 4 | Caja sellada con … | etb-frente.jpg |

- **`tipo`:** `carta_suelta` o `producto_sellado`.
- **`estado`:** en sellados, siempre `Sellado`; en cartas, Mint, Near Mint,
  Excelente o Jugada.
- **`precio`:** con punto decimal y sin signo de pesos.
- **Si algún día se agrega la importación** (propuesta en
  `docs/importar-productos.md`), esta misma plantilla sería la base.
