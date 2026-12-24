import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

const ENTRADAS = {
  "telas.html": `
    import "@astryxdesign/core/reset.css";
    import "@astryxdesign/core/astryx.css";
    import "./src/produto.css";
    import { abrirPrototipo } from "@adaflow/telas/prototipo";
    import { marca, tema } from "./src/marca";
    import { telas } from "./src/telas";
    abrirPrototipo({ marca, tema, telas });`,
  "design-system.html": `
    import "@astryxdesign/core/reset.css";
    import "@astryxdesign/core/astryx.css";
    import "./src/produto.css";
    import { abrirDesignSystem } from "@adaflow/telas/design-system";
    import { marca, tema } from "./src/marca";
    import { icones, figuras, pecas } from "./src/design-system";
    abrirDesignSystem({ marca, tema, icones, figuras, pecas });`,
};

/** Fontes que só cobrem outros alfabetos: fora do arquivo, que precisa abrir rápido. */
const soLatinas = {
  name: "so-fontes-latinas",
  setup(b) {
    b.onLoad({ filter: /-(cyrillic|cyrillic-ext|greek|greek-ext|vietnamese|hebrew|arabic|devanagari)-[^/\\]*\.woff2?$/ }, () => ({
      contents: "",
      loader: "dataurl",
    }));
  },
};

export function paginaUnica({ css, js }) {
  const estilo = css.replace(/<\/style/gi, "<\\/style");
  const codigo = js.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Carregando</title>
<style>${estilo}</style>
</head>
<body>
<div id="raiz"></div>
<script>${codigo}</script>
</body>
</html>
`;
}

/** Monta cada página num arquivo só, com CSS, fontes e código dentro: abre sem servidor nem internet. */
export async function montar(pasta, saida = join(pasta, "pronto")) {
  if (!existsSync(join(pasta, "src", "marca.ts")) && !existsSync(join(pasta, "src", "marca.tsx"))) {
    throw new Error(`Não achei src/marca.ts em ${pasta}. Comece com: npx @adaflow/telas novo <pasta>`);
  }
  mkdirSync(saida, { recursive: true });
  const arquivos = await Promise.all(
    Object.entries(ENTRADAS).map(async ([nome, contents]) => {
      const { outputFiles } = await build({
        stdin: { contents, resolveDir: pasta, loader: "tsx" },
        bundle: true,
        write: false,
        minify: true,
        outdir: saida,
        format: "iife",
        target: "es2022",
        jsx: "automatic",
        define: { "process.env.NODE_ENV": '"production"' },
        loader: { ".woff2": "dataurl", ".woff": "empty", ".svg": "dataurl", ".png": "dataurl", ".jpg": "dataurl" },
        plugins: [soLatinas],
        logLevel: "silent",
      });
      const parte = (fim) => outputFiles.find((f) => f.path.endsWith(fim))?.text ?? "";
      const destino = join(saida, nome);
      writeFileSync(destino, paginaUnica({ css: parte(".css"), js: parte(".js") }));
      return destino;
    }),
  );
  return arquivos;
}
