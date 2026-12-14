import Image from "next/image";
import type { CSSProperties } from "react";
import { esFotoValida } from "@/lib/fotos";
import type { Tipo } from "@/types/producto";

// Pares de colores para el dibujo de respaldo (cuando el producto no tiene foto).
const COLORES = [
  ["#ffb23d", "#c2301e"],
  ["#5b8cff", "#2b1a7a"],
  ["#c47bff", "#3b1466"],
  ["#4fd1a5", "#11594a"],
  ["#ffd84d", "#a8640c"],
  ["#ff7aa8", "#7a1a4a"],
] as const;

// Siempre el mismo color para el mismo producto (según su slug).
function colorPara(slug: string) {
  let suma = 0;
  for (const letra of slug) suma = (suma * 31 + letra.charCodeAt(0)) >>> 0;
  return COLORES[suma % COLORES.length];
}

// Reglas de fotos en src/lib/fotos.ts (locales o de Storage). Cualquier otra
// cosa usa el dibujo de respaldo.
export { esFotoLocal, esFotoValida } from "@/lib/fotos";

type Props = {
  nombre: string;
  slug: string;
  tipo: Tipo;
  fotos: string[];
  // Ancho aproximado en pantalla, para que Next sirva el tamaño adecuado.
  sizes: string;
  className?: string;
  // true en la página de detalle: la imagen principal carga de inmediato.
  prioridad?: boolean;
};

export function ProductoImagen({
  nombre,
  slug,
  tipo,
  fotos,
  sizes,
  className = "",
  prioridad,
}: Props) {
  const foto = fotos.find(esFotoValida);

  // Mismo marco (proporción de carta) para todos, así la cuadrícula queda pareja.
  if (foto) {
    return (
      <div
        className={`relative aspect-[63/88] w-full overflow-hidden rounded-[5%/3.6%] bg-surface-2 ${className}`}
      >
        <Image
          src={foto}
          alt={nombre}
          fill
          sizes={sizes}
          priority={prioridad}
          // Cartas: llenan el marco. Sellados: se ven completos.
          className={tipo === "producto_sellado" ? "object-contain p-[6%]" : "object-cover"}
        />
      </div>
    );
  }

  const [a, b] = colorPara(slug);
  const colores = { "--a": a, "--b": b } as CSSProperties;

  // Respaldo para productos sellados: una caja (clases .caja de globals.css).
  if (tipo === "producto_sellado") {
    return (
      <div
        role="img"
        aria-label={`${nombre} (sin foto)`}
        className={`caja w-full ${className}`}
        style={colores}
      >
        <div className="caja-tapa" aria-hidden="true">
          Sellado
        </div>
        <div className="caja-emblema" aria-hidden="true" />
        <div className="caja-nombre" aria-hidden="true">
          {nombre}
        </div>
      </div>
    );
  }

  // Respaldo para cartas sueltas (clases .card de globals.css).
  return (
    <div
      role="img"
      aria-label={`${nombre} (sin foto)`}
      className={`card w-full ${className}`}
      style={colores}
    >
      <div className="card-top" aria-hidden="true">
        <span className="truncate">{nombre}</span>
      </div>
      <div className="card-art" aria-hidden="true" />
      <div className="card-lines" aria-hidden="true" />
    </div>
  );
}
