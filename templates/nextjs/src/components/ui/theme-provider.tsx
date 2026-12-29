"use client";

import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import { LinkProvider } from "@astryxdesign/core/Link";
import ptBR from "@astryxdesign/core/locales/pt-BR.generated.js";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import Link from "next/link";
import type { ReactNode } from "react";

/** As cores e medidas do app ficam em src/app/theme.css, por cima do tema neutro. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <InternationalizationProvider locale="pt-BR" messages={{ "pt-BR": ptBR }}>
      <Theme theme={neutralTheme} mode="light">
        <LinkProvider component={Link}>{children}</LinkProvider>
      </Theme>
    </InternationalizationProvider>
  );
}
