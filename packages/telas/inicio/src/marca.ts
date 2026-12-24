import "@fontsource-variable/libre-franklin";
import type { Marca } from "@adaflow/telas/prototipo";
import { themePalette } from "@astryxdesign/core/palette";
import { defineTheme } from "@astryxdesign/core/theme";

// EXEMPLO: troque tudo aqui pelo produto do PRD. A direção sai do trabalho de quem usa, não de um gosto.
export const marca: Marca = {
  nome: "Pátio",
  frase: "A semana da oficina da frota, box por box.",
  conceito:
    "Quadro de oficina. O chefe da oficina decide olhando quais boxes estão ocupados e o que passou da hora, então a semana inteira cabe na tela e só o atraso chama atenção.",
  assinatura: "A semana dos boxes: cada serviço ocupa as horas que leva, e o que passou do prazo prometido fica marcado em vermelho até a linha de agora.",
  porques: [
    { decisao: "Verde de oficina como cor de ação", motivo: "Vermelho e amarelo ficam livres para atraso e espera de peça." },
    { decisao: "Libre Franklin em tudo", motivo: "Letra de placa e de formulário, firme em tamanho pequeno, com números de mesma largura para placa e valor." },
    { decisao: "Cantos de 3 px", motivo: "Fichas e placas têm canto quase reto; canto redondo grande deixaria a semana com cara de calendário pessoal." },
  ],
};

const familia = { family: "Libre Franklin Variable", fallbacks: "Arial, sans-serif" };

/** Tema do produto. Cada cor é [claro, escuro]. Nenhuma outra parte do projeto escreve cor. */
export const tema = defineTheme({
  name: "patio",
  typography: { scale: { base: 14, ratio: 1.2 }, body: familia, heading: { ...familia, weight: "semibold" } },
  radius: { base: 3, multiplier: 1 },
  motion: { fast: 140, medium: 240, slow: 400, ratio: 0.75 },
  palette: themePalette({
    accent: "#1f6b4a",
    neutral: "#6c716d",
    success: "#2f7d4f",
    info: "#23598f",
    warning: "#935c00",
    danger: "#b3261e",
    recipe: "astryx-oklch-v2",
  }),
});
