import type { Metadata } from "next";
import ProductoNoEncontrado from "../[slug]/not-found";

// Destino del proxy cuando /catalogo/<slug> no existe o no está activo: así
// la respuesta sale con un 404 REAL (ver src/proxy.ts).
export const metadata: Metadata = {
  title: "Producto no disponible | PokeMart",
  robots: { index: false, follow: true },
};

export default function NoDisponible() {
  return <ProductoNoEncontrado />;
}
