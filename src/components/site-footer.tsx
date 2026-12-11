import { CONTENEDOR } from "./contenedor";

export function SiteFooter() {
  return (
    <footer
      className={`mt-24 border-t border-line pt-7 pb-10 text-xs text-muted ${CONTENEDOR}`}
    >
      <p>© PokeMart. Precios en pesos mexicanos (MXN).</p>
      <p className="mt-2">
        Tienda independiente. No está afiliada ni respaldada por The Pokémon Company ni
        Nintendo.
      </p>
    </footer>
  );
}
