import Link from "next/link";
import { CONTENEDOR } from "./contenedor";

export function SiteFooter() {
  return (
    <footer
      className={`mt-24 border-t border-line pt-7 pb-10 text-xs text-muted ${CONTENEDOR}`}
    >
      <nav aria-label="Información legal" className="flex flex-wrap gap-x-5 gap-y-2">
        <Link href="/terminos" className="hover:text-text hover:underline">
          Términos y condiciones
        </Link>
        <Link href="/privacidad" className="hover:text-text hover:underline">
          Aviso de privacidad
        </Link>
      </nav>
      <p className="mt-3">© PokeMart. Precios en pesos mexicanos (MXN).</p>
      <p className="mt-2">
        Tienda independiente. No está afiliada ni respaldada por The Pokémon Company ni
        Nintendo.
      </p>
    </footer>
  );
}
