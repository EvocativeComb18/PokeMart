import type { Metadata } from "next";
import "./globals.css";

function urlBase(): URL | undefined {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
  } catch {
    return undefined;
  }
}

const DESCRIPCION =
  "Cartas sueltas y productos sellados de Pokémon con su estado de conservación. Envío a todo México. Tienda independiente.";

export const metadata: Metadata = {
  metadataBase: urlBase(),
  title: "PokeMart | Cartas y productos Pokémon",
  description: DESCRIPCION,
  openGraph: {
    type: "website",
    locale: "es_MX",
    siteName: "PokeMart",
    title: "PokeMart | Cartas y productos Pokémon",
    description: DESCRIPCION,
  },
  twitter: { card: "summary" },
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
