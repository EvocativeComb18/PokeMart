import { SiteFooter } from "@/components/site-footer";
import { SiteNav } from "@/components/site-nav";

// Marco del checkout y de la página de resultado: barra y pie compartidos.
export default function CheckoutLayout({ children }: LayoutProps<"/checkout">) {
  return (
    <>
      <SiteNav />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </>
  );
}
