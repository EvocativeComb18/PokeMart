import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

// Marco del catálogo: barra y pie compartidos. También envuelve la pantalla
// de "carta no encontrada".
export default function CatalogoLayout({ children }: LayoutProps<"/catalogo">) {
  return (
    <>
      <SiteNav actual="catalogo" />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
