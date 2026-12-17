import type { Metadata, Viewport } from "next";
import { MARCA, urlPublicaSitio } from "@/config/marca";
import "./globals.css";

function urlBase(): URL | undefined {
  const url = urlPublicaSitio();
  return url ? new URL(url) : undefined;
}

// Nombre, lema y descripción: src/config/marca.ts.
const TITULO = `${MARCA.nombre} | ${MARCA.lema}`;

export const metadata: Metadata = {
  metadataBase: urlBase(),
  title: TITULO,
  description: MARCA.descripcion,
  applicationName: MARCA.nombre,
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: MARCA.nombre,
    title: TITULO,
    description: MARCA.descripcion,
  },
  twitter: { card: "summary" },
};

// Celular: ancho del dispositivo y escala inicial 1 (Next ya lo pone por
// omisión; se deja explícito). NO se bloquea el zoom (maximumScale /
// userScalable): impedirlo es una barrera de accesibilidad. iOS no hace zoom
// al enfocar un campo porque todos los campos usan letra de 16 px o más.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#000000",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-MX" className="h-full">
      <body className="flex min-h-full flex-col font-sans leading-normal">
        {children}
      </body>
    </html>
  );
}
