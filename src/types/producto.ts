// Tipos del catálogo. Las listas cerradas deben coincidir con los CHECK de
// supabase/migrations/0002_productos.sql.

export const TIPOS = [
  { valor: "carta_suelta", etiqueta: "Cartas sueltas" },
  { valor: "producto_sellado", etiqueta: "Productos sellados" },
] as const;
export type Tipo = (typeof TIPOS)[number]["valor"];

// Estados de conservación (solo cartas sueltas).
export const ESTADOS = ["Mint", "Near Mint", "Excelente", "Jugada"] as const;
export type Estado = (typeof ESTADOS)[number];

// Estado fijo de los productos sellados.
export const ESTADO_SELLADO = "Sellado";

export const IDIOMAS = ["Español", "Inglés", "Japonés", "Otro"] as const;
export type Idioma = (typeof IDIOMAS)[number];

// Orden del catálogo. La primera opción es la de por defecto.
export const ORDENES = [
  { valor: "recientes", etiqueta: "Más recientes" },
  { valor: "precio-asc", etiqueta: "Precio: menor a mayor" },
  { valor: "precio-desc", etiqueta: "Precio: mayor a menor" },
] as const;
export type Orden = (typeof ORDENES)[number]["valor"];

type ProductoBase = {
  id: string;
  slug: string;
  nombre: string;
  edicion: string;
  idioma: Idioma;
  precioCentavos: number;
  cantidad: number;
  descripcion: string;
  // Rutas locales ("/productos/archivo.jpg") por ahora.
  fotos: string[];
  activa: boolean;
  createdAt: string;
  updatedAt: string;
};

// Igual que el CHECK productos_tipo_coherente de la migración: TypeScript
// no deja crear un sellado con rareza ni una carta suelta con estado "Sellado".
export type CartaSuelta = ProductoBase & {
  tipo: "carta_suelta";
  estado: Estado;
  rareza: string;
};

export type ProductoSellado = ProductoBase & {
  tipo: "producto_sellado";
  estado: typeof ESTADO_SELLADO;
  rareza: null;
};

export type Producto = CartaSuelta | ProductoSellado;

// Filtros ya validados en el servidor. Campo ausente = sin filtro.
export type FiltrosCatalogo = {
  busqueda?: string;
  tipo?: Tipo;
  estado?: Estado;
  idioma?: Idioma;
  edicion?: string;
  rareza?: string;
  precioMinCentavos?: number;
  precioMaxCentavos?: number;
  soloDisponibles: boolean;
  orden: Orden;
  // Página (desde 1). Cada página muestra LIMITE_CATALOGO productos.
  pagina: number;
};

// Opciones de edición y rareza: salen de los productos activos.
export type OpcionesFiltro = {
  ediciones: string[];
  rarezas: string[];
};

// Lo que toda fuente de datos del catálogo debe ofrecer (local o Supabase).
// Todas las funciones devuelven SOLO productos activos.
// listarProductos devuelve hasta LIMITE_CATALOGO + 1 productos de la página
// pedida: el de más solo sirve para saber si hay una página siguiente.
export type FuenteCatalogo = {
  listarProductos(filtros: FiltrosCatalogo): Promise<Producto[]>;
  obtenerProductoPorSlug(slug: string): Promise<Producto | null>;
  listarOpcionesFiltro(): Promise<OpcionesFiltro>;
  // Para el carrito: los productos ACTIVOS con esos ids, leídos en el momento
  // (sin caché). Los ids ya vienen validados como uuid.
  obtenerProductosPorIds(ids: string[]): Promise<Producto[]>;
};
