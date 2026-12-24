/// <reference lib="dom" />
type Rgb = [number, number, number];

/** Converte qualquer cor do CSS (inclusive oklch) para RGB pelo próprio navegador. */
export function emRgb(cor: string): Rgb {
  const quadro = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  quadro.fillStyle = cor;
  quadro.fillRect(0, 0, 1, 1);
  const [r, g, b] = quadro.getImageData(0, 0, 1, 1).data;
  return [r!, g!, b!];
}

export const corEmHex = (cor: string) => `#${emRgb(cor).map((n) => n.toString(16).padStart(2, "0")).join("")}`;

const luz = (cor: Rgb) => {
  const [r, g, b] = cor.map((n) => {
    const c = n / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function contraste(a: string, b: string): number {
  const [clara, escura] = [luz(emRgb(a)), luz(emRgb(b))].sort((x, y) => y - x) as [number, number];
  return (clara + 0.05) / (escura + 0.05);
}
