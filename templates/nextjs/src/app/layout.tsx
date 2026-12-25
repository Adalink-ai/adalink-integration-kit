import type { Metadata } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { LayerStyles, ThemeProvider } from "@/components/ui";
import { APP_NAME } from "./app-info";
import "./globals.css";

export const metadata: Metadata = { title: APP_NAME };

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  // Página pronta no build não recebe o nonce da CSP, e o navegador bloquearia os scripts dela.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="pt-BR" data-theme="light">
      <body>
        <LayerStyles nonce={nonce} />
        <a className="skip-link" href="#conteudo">
          Ir para o conteúdo
        </a>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
