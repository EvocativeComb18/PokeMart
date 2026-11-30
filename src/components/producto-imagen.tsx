import type { CSSProperties } from "react";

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

type Props = {
  nombre: string;
  slug: string;
  fotos: string[];
  className?: string;
  // true en la página de detalle: la imagen principal carga de inmediato.
  prioridad?: boolean;
};

export function ProductoImagen({ nombre, slug, fotos, className = "", prioridad }: Props) {
  const foto = fotos[0];

  if (foto) {
    // <img> normal por ahora: next/image necesita configurar remotePatterns
    // para Supabase Storage (pendiente, ver CLAUDE.md).
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={foto}
        alt={nombre}
        loading={prioridad ? "eager" : "lazy"}
        className={`aspect-[63/88] w-full rounded-[5%/3.6%] object-cover ${className}`}
      />
    );
  }

  // Respaldo dibujado en CSS (clases .card de globals.css).
  const [a, b] = colorPara(slug);
  return (
    <div
      role="img"
      aria-label={`${nombre} (sin foto)`}
      className={`card w-full ${className}`}
      style={{ "--a": a, "--b": b } as CSSProperties}
    >
      <div className="card-top" aria-hidden="true">
        <span className="truncate">{nombre}</span>
      </div>
      <div className="card-art" aria-hidden="true" />
      <div className="card-lines" aria-hidden="true" />
    </div>
  );
}
