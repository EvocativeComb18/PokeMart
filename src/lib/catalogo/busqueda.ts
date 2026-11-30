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
