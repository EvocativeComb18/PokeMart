// Normalización para buscar sin acentos ni mayúsculas.
//
// ⚠️ Debe hacer EXACTAMENTE lo mismo que la columna generada nombre_busqueda
// de supabase/migrations/0002_productos.sql:
//   translate(lower(nombre), CON_ACENTO, SIN_ACENTO)
// Si cambias estas listas, cambia también la migración (y viceversa).

const CON_ACENTO =
  "áàâäãåéèêëíìîïóòôöõúùûüñçýÁÀÂÄÃÅÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÑÇÝ";
const SIN_ACENTO =
  "aaaaaaeeeeiiiiooooouuuuncyaaaaaaeeeeiiiiooooouuuuncy";

// "Pokémon ÉLITE" -> "pokemon elite"
export function normalizarBusqueda(texto: string): string {
  // NFC: une letra + acento sueltos (como los escriben algunos teclados) en
  // un solo carácter, para que la tabla de arriba los reconozca.
  const minusculas = texto.normalize("NFC").toLowerCase();
  let resultado = "";
  for (const letra of minusculas) {
    const i = CON_ACENTO.indexOf(letra);
    resultado += i === -1 ? letra : SIN_ACENTO[i];
  }
  return resultado;
}

// Escapa los comodines de LIKE para que el texto se busque literal:
// \ (el propio carácter de escape), % (cualquier texto) y _ (un carácter).
// La coma no es especial en .ilike(), pero se escapa también como defensa
// por si este texto llegara a un filtro con listas. El "*" se quita antes
// (limpiarTextoBusqueda) porque PostgREST lo convierte en %.
export function escaparLike(texto: string): string {
  return texto.replace(/[\\%_,]/g, (c) => `\\${c}`);
}

// Texto de búsqueda: sin caracteres de control ni "*", espacios repetidos
// colapsados y con un máximo de caracteres.
export function limpiarTextoBusqueda(valor: string | undefined, maximo: number): string | undefined {
  if (!valor) return undefined;
  const limpio = valor
    .replace(/[\p{Cc}*]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximo)
    .trim();
  return limpio || undefined;
}
