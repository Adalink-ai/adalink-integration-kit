// Regras que se leem no código das telas. As que dependem da tela desenhada ficam em navegador.mjs.
const FIGURAS_ASTRYX = /from\s+["']@astryxdesign\/core\/([A-Za-z]+)["']/g;
const MOLDURA = new Set(["theme", "i18n", "palette", "HStack", "VStack", "Stack", "Text", "Heading", "Icon"]);
const NATIVOS = { select: "Selector", table: "Table", input: "TextInput", textarea: "TextArea", dialog: "Dialog" };
const LETRA_COMUM = /family:\s*["'](Inter|Geist|Roboto|Arial|Helvetica|system-ui|Segoe UI|Open Sans)( Variable)?["']/i;

const linhaDe = (texto, posicao) => texto.slice(0, posicao).split("\n").length;
const semComentario = (texto) => texto.replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/[^\n]*/g, (t) => t.replace(/[^\n]/g, " "));

/** @param {{caminho: string, texto: string}[]} arquivos @returns {string[]} */
export function conferirCodigo(arquivos) {
  const faltas = [];
  const pecas = new Set();
  const desenhos = new Set();
  let figuras = 0;
  for (const { caminho, texto: original } of arquivos) {
    const texto = semComentario(original);
    const falta = (posicao, mensagem) => faltas.push(`${caminho}:${linhaDe(texto, posicao)} ${mensagem}`);
    const marca = /(^|\/)marca\.tsx?$/.test(caminho);
    for (const m of texto.matchAll(FIGURAS_ASTRYX)) if (!MOLDURA.has(m[1])) pecas.add(m[1]);
    if (texto.includes("@lucasmarkes/hairline")) figuras += 1;
    for (const m of texto.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']lucide-react["']/g)) {
      for (const n of m[1].split(",")) if (n.trim() && !/^type\s/.test(n.trim())) desenhos.add(n.trim().split(/\s+as\s+/)[0]);
    }
    if (!marca) {
      for (const m of texto.matchAll(/#[0-9a-f]{6}\b|\b(?:rgba?|hsla?|oklch)\(/gi)) falta(m.index, `cor escrita à mão (${m[0]}); use uma variável do tema`);
    } else if (LETRA_COMUM.test(texto)) {
      falta(texto.search(LETRA_COMUM), "letra que todo app gerado usa; escolha uma do Fontsource que combine com o produto");
    }
    for (const m of texto.matchAll(/\p{Extended_Pictographic}/gu)) if (!/[©®™]/.test(m[0])) falta(m.index, `emoji ${m[0]}; use um ícone do conjunto ou nada`);
    for (const m of texto.matchAll(/[\u2013\u2014]/g)) falta(m.index, "travessão no texto; use vírgula, dois-pontos ou ponto");
    for (const m of texto.matchAll(/radial-gradient|conic-gradient|backdrop-filter|background-clip:\s*text/g)) falta(m.index, `${m[0]} é enfeite; tire`);
    if (/\.tsx$/.test(caminho)) {
      for (const m of texto.matchAll(/<(select|table|input|textarea|dialog)[\s>]/g)) falta(m.index, `<${m[1]}> feito à mão; use ${NATIVOS[m[1]]} do Astryx`);
    }
  }
  if (pecas.size < 8) faltas.push(`Só ${pecas.size} componentes do Astryx nas telas; use pelo menos 8. Veja: npx astryx component --list`);
  if (figuras === 0) faltas.push("Nenhuma figura da Hairline; ponha uma no estado vazio ou de boas-vindas. Lista em guia/figuras.md");
  const lista = arquivos.find(({ caminho }) => /(^|\/)design-system\.tsx$/.test(caminho));
  const mostrados = lista && /export const icones\s*(?::[^=]+)?=\s*\{([^}]*)\}/.exec(semComentario(lista.texto));
  if (mostrados) {
    const nomes = mostrados[1].split(/[,:]/).map((n) => n.trim());
    const fora = [...desenhos].filter((n) => !nomes.includes(n));
    if (fora.length > 0) faltas.push(`Ícones usados e fora do design system: ${fora.join(", ")}; inclua em \`icones\``);
    if (desenhos.size < 5) faltas.push(`Só ${desenhos.size} ícones no app; a navegação e as ações que se repetem pedem um conjunto de pelo menos 5`);
  }
  return faltas;
}

const ESTADOS = [
  ["vazio", /vazi|sem /i],
  ["carregando", /carreg/i],
  ["erro", /erro|falha/i],
];

/** @param {{id: string, estados: string[]}[]} telas */
export function conferirEstados(telas) {
  const todos = telas.flatMap((t) => t.estados);
  return ESTADOS.filter(([, padrao]) => !todos.some((e) => padrao.test(e))).map(([nome]) => `Nenhuma tela mostra o estado ${nome}.`);
}

const MAIOR_FUNDO = 0.85;
const SALTO_DE_LETRA = 1.9;
const MAIOR_VAO = 480;
const MENOR_ALTURA = 0.4;

/** O acabamento em números, na tela cheia do computador. @param {{fundo: number, letras: [number, number][], vaos: number[], alturas: number[]}} medida */
export function conferirAcabamento({ fundo, letras, vaos, alturas }) {
  const faltas = [];
  if (fundo > MAIOR_FUNDO) {
    faltas.push(`${Math.round(fundo * 100)}% da tela é de uma cor só; separe o chão, a superfície de trabalho e um destaque (Moldura e .superficie do exemplo)`);
  }
  if (letras.length > 0) {
    const [corpo] = letras.reduce((a, b) => (b[1] > a[1] ? b : a));
    const base = Math.max(corpo, 14);
    const maior = Math.max(...letras.map(([tamanho]) => tamanho));
    if (maior < base * SALTO_DE_LETRA) faltas.push(`a maior letra tem ${Math.round(maior)} px e o texto ${Math.round(base)}; o que a pessoa veio decidir pede perto do dobro (type="display-3" ou maior)`);
  }
  const vazias = vaos.filter((v) => v > MAIOR_VAO);
  if (vazias.length >= 3) {
    faltas.push(`${vazias.length} linhas com um vão de até ${Math.max(...vazias)} px entre o nome e o resto; ponha no meio o dado que ajuda a decidir ou estreite a lista`);
  }
  const ocupada = Math.max(...alturas);
  if (ocupada < MENOR_ALTURA) {
    faltas.push(`o conteúdo ocupa só ${Math.round(ocupada * 100)}% da altura nas duas metades da tela; traga a peça da assinatura em tamanho grande (Entrada.tsx do exemplo)`);
  }
  return faltas;
}

/** Uma linha por defeito: a mesma falta em trinta telas quase sempre tem uma causa só. @param {{onde: string, falta: string}[]} faltas */
export function juntarRepetidas(faltas) {
  const lugares = new Map();
  for (const { onde, falta } of faltas) lugares.set(falta, [...(lugares.get(falta) ?? []), onde]);
  return [...lugares].map(([falta, onde]) => `${onde[0]}${onde.length > 1 ? ` e mais ${onde.length - 1}` : ""}: ${falta}`);
}

/** O exemplo é um ponto de partida: se sobrou, a tela não é do produto pedido. */
export function conferirExemplo(arquivos) {
  return arquivos
    .filter(({ texto }) => /P[áa]tio|SemanaDosBoxes|OS 48\d\d/.test(texto))
    .map(({ caminho }) => `${caminho} ainda tem o exemplo do kit; troque pelo produto.`);
}
