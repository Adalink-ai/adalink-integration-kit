import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { lerCodigo } from "./codigo.mjs";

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

/** Abre o conteúdo comprimido: sem isso a página passa dos 2 MB que o chat da Adalink aceita publicar. */
const ABRIR = `
const abrir = async (id) => {
  const bytes = Uint8Array.from(atob(document.getElementById(id).textContent), (c) => c.charCodeAt(0));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
};
window.__fonte = "<!doctype html>" + document.documentElement.outerHTML + "</html>";
Promise.all([abrir("estilo"), abrir("codigo")]).then(([css, js]) => {
  document.head.append(Object.assign(document.createElement("style"), { textContent: css }));
  document.body.append(Object.assign(document.createElement("script"), { textContent: js }));
});`;

export function paginaUnica({ css, js }) {
  const comprimir = (texto) => gzipSync(texto, { level: 9 }).toString("base64");
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Carregando</title>
</head>
<body>
<div id="raiz"></div>
<script type="text/plain" id="estilo">${comprimir(css)}</script>
<script type="text/plain" id="codigo">${comprimir(js)}</script>
<script>${ABRIR}</script>
</body>
</html>
`;
}

/** O código das telas num documento só: é o que a equipe que constrói o app lê. */
export function documentoDoCodigo(arquivos) {
  const partes = arquivos.map(({ caminho, texto }) => `## ${caminho}\n\n\`\`\`${caminho.split(".").pop()}\n${texto.trimEnd()}\n\`\`\``);
  return ["# Código das telas", "Tema, componentes e telas aprovadas, com Astryx e Hairline.", ...partes].join("\n\n") + "\n";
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
  const codigo = join(saida, "codigo.md");
  writeFileSync(codigo, documentoDoCodigo(lerCodigo(pasta)));
  return [...arquivos, codigo];
}
