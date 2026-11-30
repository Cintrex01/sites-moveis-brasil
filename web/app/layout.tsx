import type { Metadata } from "next";
import { SCRIPT_DO_TEMA } from "../lib/tema.ts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sites móveis no Brasil",
  description: "Mapa interativo dos sites de telefonia móvel com dados da Anatel e do IBGE.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // o script do cabecalho define data-tema antes de o React assumir a pagina
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_DO_TEMA }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
