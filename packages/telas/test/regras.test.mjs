import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { lerCodigo } from "../src/codigo.mjs";
import { documentoDoCodigo, paginaUnica } from "../src/montar.mjs";
import { novo } from "../src/novo.mjs";
import { conferirAcabamento, conferirCodigo, conferirEstados, conferirExemplo, juntarRepetidas } from "../src/regras.mjs";

const inicio = fileURLToPath(new URL("../inicio", import.meta.url));
const pastas = [];
const pastaNova = () => {
  const pasta = mkdtempSync(join(tmpdir(), "telas-"));
  pastas.push(pasta);
  return pasta;
};
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true });
});

const PECAS = ["Button", "Table", "Banner", "Link", "Dialog", "Drawer", "Selector", "TextInput"]
  .map((p) => `import { ${p} } from "@astryxdesign/core/${p}";`)
  .join("\n");
const tela = (texto) => [{ caminho: "src/telas/A.tsx", texto: `${PECAS}\nimport { Riffle } from "@lucasmarkes/hairline/react";\n${texto}` }];

describe("regras do código", () => {
  it("o exemplo do kit passa nas próprias regras e é acusado quando sobra", () => {
    const arquivos = lerCodigo(inicio);
    expect(conferirCodigo(arquivos)).toEqual([]);
    expect(conferirExemplo(arquivos).length).toBeGreaterThan(0);
    expect(conferirExemplo(tela("<Button label='Salvar' />"))).toEqual([]);
  });

  it.each([
    ["cor escrita à mão", "const c = '#ff0000';"],
    ["cor escrita à mão", "const c = 'rgb(0 0 0 / 20%)';"],
    ["use Table do Astryx", "<table >"],
    ["emoji", "<Text>🚀 Pronto</Text>"],
    ["travessão", "<Text>Prazo \u2014 hoje</Text>"],
    ["é enfeite", "background: radial-gradient(red, blue)"],
  ])("acusa: %s", (esperado, texto) => {
    const faltas = conferirCodigo(tela(texto));
    expect(faltas).toHaveLength(1);
    expect(faltas[0]).toContain(esperado);
    expect(faltas[0]).toMatch(/^src\/telas\/A\.tsx:10 /);
  });

  it("não acusa comentário nem link com #", () => {
    expect(conferirCodigo(tela("// antes era #ff0000 \u2014 mudou\n<a href='#dados'>Dados</a>"))).toEqual([]);
  });

  it("acusa tela sem os componentes do Astryx, sem figura e com letra comum", () => {
    const faltas = conferirCodigo([{ caminho: "src/marca.ts", texto: 'const f = { family: "Inter Variable" };' }]);
    expect(faltas.join("\n")).toMatch(/letra que todo app[\s\S]*Só 0 componentes[\s\S]*Nenhuma figura/);
  });

  it("acusa ícone fora do design system e conjunto pequeno demais", () => {
    const comIcones = (usados, mostrados) => [
      ...tela(`import { ${usados} } from "lucide-react";`),
      { caminho: "src/design-system.tsx", texto: `export const icones = { ${mostrados} };` },
    ];
    expect(conferirCodigo(comIcones("Search, Plus, Clock, Truck, X", "Search, Plus, Clock, Truck, X"))).toEqual([]);
    expect(conferirCodigo(comIcones("Search, Plus, Clock, Truck, X", "Search, Plus, Clock, Truck"))[0]).toMatch(/fora do design system: X/);
    expect(conferirCodigo(comIcones("Search", "Search"))[0]).toMatch(/Só 1 ícones/);
  });

  it("junta a mesma falta de várias telas numa linha", () => {
    const faltas = [{ onde: "a, claro", falta: "x" }, { onde: "b, claro", falta: "y" }, { onde: "a, escuro", falta: "x" }];
    expect(juntarRepetidas(faltas)).toEqual(["a, claro e mais 1: x", "b, claro: y"]);
  });

  it("acusa tela de uma cor só, sem salto de letra e com linhas vazias", () => {
    const boa = { fundo: 0.6, letras: [[14, 500], [12, 200], [29, 20]], vaos: [0, 300, 600], alturas: [0.3, 0.8] };
    expect(conferirAcabamento(boa)).toEqual([]);
    expect(conferirAcabamento({ ...boa, fundo: 0.98 })[0]).toMatch(/98% da tela/);
    expect(conferirAcabamento({ ...boa, letras: [[15, 500], [27, 20]] })[0]).toMatch(/maior letra tem 27 px e o texto 15/);
    expect(conferirAcabamento({ ...boa, letras: [[12, 500], [14, 400], [24, 20]] })[0]).toMatch(/o texto 14/);
    expect(conferirAcabamento({ ...boa, alturas: [0.29, 0.13] })[0]).toMatch(/só 29% da altura/);
    expect(conferirAcabamento({ ...boa, vaos: [700, 650, 766] })[0]).toMatch(/3 linhas com um vão de até 766 px/);
  });

  it("pede vazio, carregando e erro em algum lugar", () => {
    expect(conferirEstados([{ id: "a", estados: ["cheio", "vazio"] }])).toHaveLength(2);
    expect(conferirEstados([{ id: "a", estados: ["cheio", "sem resultado", "carregando", "erro"] }])).toEqual([]);
  });
});

describe("novo", () => {
  it("copia o início e o guia com a versão do pacote e não escreve por cima", () => {
    const pasta = pastaNova();
    novo(pasta);
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    expect(JSON.parse(readFileSync(join(pasta, "package.json"), "utf8")).dependencies["@adaflow/telas"]).toBe(version);
    expect(readFileSync(join(pasta, "guia", "COMECE-AQUI.md"), "utf8")).toContain("Hallmark");
    expect(() => novo(pasta)).toThrow(/já tem arquivos/);
  });
});

it("a página única guarda o conteúdo comprimido e não deixa o código fechar a própria marca", () => {
  const js = "const a = '</script><!--';";
  const html = paginaUnica({ css: "a{content:'</style>'}", js });
  expect(html.match(/<\/script>/g)).toHaveLength(3);
  expect(html).not.toContain("<!--");
  const guardado = /id="codigo">([^<]+)</.exec(html)[1];
  expect(gunzipSync(Buffer.from(guardado, "base64")).toString()).toBe(js);
});

it("o documento do código traz o tema e cada tela", () => {
  const texto = documentoDoCodigo(lerCodigo(inicio));
  expect(texto).toContain("## src/marca.ts");
  expect(texto).toContain("## src/telas/Semana.tsx");
});
