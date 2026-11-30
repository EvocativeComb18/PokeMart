// Tipos del catálogo. Las listas cerradas deben coincidir con los CHECK de
// supabase/migrations/0002_productos.sql.

export const ESTADOS = ["Mint", "Near Mint", "Excelente", "Jugada"] as const;
export type Estado = (typeof ESTADOS)[number];

export const IDIOMAS = ["Español", "Inglés", "Japonés", "Otro"] as const;
export type Idioma = (typeof IDIOMAS)[number];

// Orden del catálogo. La primera opción es la de por defecto.
export const ORDENES = [
  { valor: "recientes", etiqueta: "Más recientes" },
  { valor: "precio-asc", etiqueta: "Precio: menor a mayor" },
  { valor: "precio-desc", etiqueta: "Precio: mayor a menor" },
] as const;
export type Orden = (typeof ORDENES)[number]["valor"];

export type Producto = {
  id: string;
  slug: string;
  nombre: string;
  edicion: string;
  rareza: string;
  estado: Estado;
  idioma: Idioma;
  precioCentavos: number;
  cantidad: number;
  descripcion: string;
  fotos: string[];
  activa: boolean;
  createdAt: string;
  updatedAt: string;
};

// Filtros ya validados en el servidor. Campo ausente = sin filtro.
export type FiltrosCatalogo = {
  busqueda?: string;
  estado?: Estado;
  idioma?: Idioma;
  edicion?: string;
  rareza?: string;
  precioMinCentavos?: number;
  precioMaxCentavos?: number;
  soloDisponibles: boolean;
  orden: Orden;
};

// Opciones de edición y rareza: salen de los productos activos.
export type OpcionesFiltro = {
  ediciones: string[];
  rarezas: string[];
};

// Lo que toda fuente de datos del catálogo debe ofrecer (local o Supabase).
// Todas las funciones devuelven SOLO productos activos.
export type FuenteCatalogo = {
  listarProductos(filtros: FiltrosCatalogo): Promise<Producto[]>;
  obtenerProductoPorSlug(slug: string): Promise<Producto | null>;
  listarOpcionesFiltro(): Promise<OpcionesFiltro>;
};
