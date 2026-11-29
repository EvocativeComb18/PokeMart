import { CONTENEDOR } from "./contenedor";

export function SiteFooter() {
  return (
    <footer
      className={`mt-24 border-t border-line pt-7 pb-10 text-xs text-muted ${CONTENEDOR}`}
    >
      © Holo. Precios en pesos mexicanos (MXN).
    </footer>
  );
}
