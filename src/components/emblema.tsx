import { MARCA } from "@/config/marca";

// Emblema ORIGINAL de la tienda: una carta coleccionable genérica (esquinas
// redondeadas, ligeramente inclinada) con el degradado del color de acento y
// una letra blanca. No usa ni imita logotipos, símbolos, personajes ni arte de
// Pokémon o Nintendo. Si cambia el nombre de la tienda (src/config/marca.ts),
// revisa si la letra del dibujo sigue teniendo sentido (docs/renombrar-tienda.md).
//
// Nombre accesible: por omisión es decorativo (aria-hidden), porque en la
// barra el nombre lo da el enlace que lo contiene. Con `conNombre`, el emblema
// solo se anuncia como imagen con el nombre de la tienda (MARCA.nombre).
// Solo se mueve al pasar el mouse y únicamente si la persona no pidió reducir
// el movimiento (motion-safe).
export function Emblema({ className = "", conNombre = false }: { className?: string; conNombre?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      {...(conNombre ? { role: "img", "aria-label": MARCA.nombre } : { "aria-hidden": true })}
      focusable="false"
      className={`shrink-0 -rotate-8 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-rotate-2 ${className}`}
    >
      <defs>
        <linearGradient id="emblema-degradado" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5ab0ff" />
          <stop offset="1" stopColor="#2997ff" />
        </linearGradient>
      </defs>
      <rect x="4.5" y="2" width="15" height="20" rx="3" fill="url(#emblema-degradado)" />
      <rect
        x="6"
        y="3.5"
        width="12"
        height="17"
        rx="2"
        fill="none"
        stroke="#ffffff"
        strokeOpacity="0.35"
        strokeWidth="0.8"
      />
      <path
        d="M10 16.5V7.5h3.1a2.75 2.75 0 0 1 0 5.5H10"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
