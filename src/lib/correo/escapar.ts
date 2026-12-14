// Escapa texto para meterlo en HTML de correos (nombres de productos,
// paquetería, guía: textos que escribe una persona).
export function escapar(texto: string): string {
  return texto
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
