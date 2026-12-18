// Utilidades de dinero. Todo se guarda y se calcula en centavos (enteros).

const formato = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
});

// 125050 -> "$1,250.50"
export function formatoMXN(centavos: number): string {
  return formato.format(centavos / 100);
}

// Límite razonable para filtros: $10,000,000 MXN.
const MAX_PESOS = 10_000_000;

// Texto en pesos (ej. "1250" o "1250.5") -> centavos (125050).
// Devuelve null si el texto no es un monto válido; así el filtro se ignora.
// Solo acepta dígitos y hasta 2 decimales: nada de signos, comas ni "1e5".
export function pesosACentavos(texto: string): number | null {
  const limpio = texto.trim();
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(limpio)) return null;

  const [enteros, decimales = ""] = limpio.split(".");
  const pesos = Number(enteros);
  if (pesos > MAX_PESOS) return null;

  // Se suma por partes para no depender de decimales flotantes (0.1 + 0.2...).
  return pesos * 100 + Number(decimales.padEnd(2, "0"));
}

// Envío ya guardado en un pedido: $0 se muestra como "Gratis" (envío gratis
// de la 0014). Un pedido siempre tiene productos, así que 0 nunca es "vacío".
export function textoEnvio(centavos: number): string {
  return centavos === 0 ? "Gratis" : formatoMXN(centavos);
}
