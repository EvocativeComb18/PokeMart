import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

// Marco del carrito: barra y pie compartidos.
export default function CarritoLayout({ children }: LayoutProps<"/carrito">) {
  return (
    <>
      <SiteNav actual="carrito" />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
