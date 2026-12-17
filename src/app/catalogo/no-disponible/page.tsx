import type { Metadata } from "next";
import ProductoNoEncontrado from "../[slug]/not-found";
import { tituloPagina } from "@/config/marca";

// Destino del proxy cuando /catalogo/<slug> no existe o no está activo: así
// la respuesta sale con un 404 REAL (ver src/proxy.ts).
export const metadata: Metadata = {
  title: tituloPagina("Producto no disponible"),
  robots: { index: false, follow: true },
};

export default function NoDisponible() {
  return <ProductoNoEncontrado />;
}
