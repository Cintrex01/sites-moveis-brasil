import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sites móveis no Brasil",
  description: "Mapa interativo dos sites de telefonia móvel com dados da Anatel e do IBGE.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
