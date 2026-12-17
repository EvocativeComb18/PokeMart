import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

// Marco de las páginas informativas y legales (/terminos, /privacidad,
// /envios-y-devoluciones, /preguntas-frecuentes): barra y pie compartidos.
// "(info)" es un grupo de rutas: no aparece en la URL.
export default function InfoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SiteNav />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
