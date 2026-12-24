import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const CAMINHOS = [
  process.env.CHROME_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

async function abrirNavegador() {
  const executablePath = CAMINHOS.find((c) => c && existsSync(c));
  try {
    return await chromium.launch(executablePath ? { executablePath } : {});
  } catch {
    return null;
  }
}

/** Roda dentro da página: devolve o que está cortado, ilegível ou sem nome. */
function medirPagina() {
  const faltas = [];
  const quadro = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (cor) => {
    quadro.clearRect(0, 0, 1, 1);
    quadro.fillStyle = cor;
    quadro.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = quadro.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const sobre = (cima, baixo) => [0, 1, 2].map((i) => cima[i] * cima[3] + baixo[i] * (1 - cima[3])).concat(1);
  const luz = (cor) => {
    const [r, g, b] = cor.map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const fundo = (el) => {
    const camadas = [];
    for (let e = el; e; e = e.parentElement) {
      const cor = rgba(getComputedStyle(e).backgroundColor);
      if (cor[3] > 0) camadas.push(cor);
      if (cor[3] === 1) break;
    }
    return camadas.reduceRight((baixo, cima) => sobre(cima, baixo), rgba("Canvas"));
  };
  const doCampoDesligado = (el) => {
    let e = el;
    for (let i = 0; e && i < 6; i += 1, e = e.parentElement) {
      const campos = e.querySelectorAll("input,select,textarea,button");
      if (campos.length > 0) return [...campos].every((c) => c.disabled || c.getAttribute("aria-disabled") === "true");
    }
    return false;
  };
  const largura = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > largura + 1) faltas.push(`a página rola para o lado (${document.documentElement.scrollWidth} px em ${largura})`);
  const vistos = new Set();
  const textos = document.createTreeWalker(document.getElementById("raiz"), NodeFilter.SHOW_TEXT);
  while (textos.nextNode()) {
    const texto = textos.currentNode.textContent.trim();
    const el = textos.currentNode.parentElement;
    if (!texto || vistos.has(el) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    vistos.add(el);
    const caixa = el.getBoundingClientRect();
    // Nome de campo desligado também fica claro: a exceção de contraste vale para os dois.
    if (doCampoDesligado(el)) continue;
    if (caixa.width < 2 || caixa.height < 2 || el.closest("[aria-disabled=true],:disabled,[data-disabled]")) continue;
    const estilo = getComputedStyle(el);
    const chao = fundo(el);
    const [a, b] = [luz(sobre(rgba(estilo.color), chao).slice(0, 3)), luz(chao.slice(0, 3))].sort((x, y) => y - x);
    const razao = (a + 0.05) / (b + 0.05);
    const tamanho = Number.parseFloat(estilo.fontSize);
    const minimo = tamanho >= 24 || (tamanho >= 18.66 && Number(estilo.fontWeight) >= 700) ? 3 : 4.5;
    if (razao < minimo) faltas.push(`contraste ${razao.toFixed(1)} em "${texto.slice(0, 40)}", precisa de ${minimo}`);
    if (tamanho < 11) faltas.push(`letra de ${tamanho} px em "${texto.slice(0, 40)}"`);
  }
  if (document.querySelectorAll("h1").length !== 1) faltas.push(`${document.querySelectorAll("h1").length} títulos principais, precisa de um`);
  const letra = getComputedStyle(document.querySelector("h1") ?? document.body).fontFamily.split(",")[0].replace(/["']/g, "").trim();
  if (![...document.fonts].some((f) => f.family.replace(/["']/g, "") === letra && f.status === "loaded")) faltas.push(`a letra "${letra}" não carregou; importe em src/marca.ts`);
  return [...new Set(faltas)];
}

const VISOES = [
  { nome: "claro", modo: "light", viewport: { width: 1440, height: 900 } },
  { nome: "escuro", modo: "dark", viewport: { width: 1440, height: 900 } },
  { nome: "celular", modo: "light", viewport: { width: 390, height: 844 } },
];

/** Abre toda tela, em todo estado, no claro, no escuro e no celular; mede e guarda uma foto de cada. */
export async function conferirNoNavegador(pronto, fotos) {
  const navegador = await abrirNavegador();
  if (!navegador) return null;
  mkdirSync(fotos, { recursive: true });
  const faltas = [];
  let telas = [];
  try {
    const abrir = async (visao, arquivo, hash) => {
      const pagina = await navegador.newPage({ viewport: visao.viewport, reducedMotion: "reduce" });
      const erros = [];
      pagina.on("pageerror", (e) => erros.push(`erro no código: ${e.message.split("\n")[0]}`));
      await pagina.goto(`${pathToFileURL(resolve(pronto, arquivo)).href}#${hash}`);
      await pagina.waitForFunction(() => document.getElementById("raiz").childElementCount > 0, null, { timeout: 10_000 }).catch(() => erros.push("a página não desenhou nada"));
      await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
      await pagina.waitForTimeout(150);
      return { pagina, erros };
    };
    const inicio = await abrir(VISOES[0], "telas.html", "");
    telas = (await inicio.pagina.evaluate(() => window.__telas)) ?? [];
    faltas.push(...inicio.erros);
    await inicio.pagina.close();

    const trabalhos = VISOES.flatMap((visao) => [
      ...telas.flatMap((t) => t.estados.map((e) => ({ visao, arquivo: "telas.html", nome: `${t.id}-${e.replace(/\s+/g, "-")}`, hash: `${t.id}/${encodeURI(e)}/${visao.modo}/so` }))),
      { visao, arquivo: "design-system.html", nome: "design-system", hash: visao.modo },
    ]);
    const fila = [...trabalhos];
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let t = fila.shift(); t; t = fila.shift()) {
          const { pagina, erros } = await abrir(t.visao, t.arquivo, t.hash);
          erros.push(...(await pagina.evaluate(medirPagina).catch((e) => [String(e.message)])));
          await pagina.screenshot({ path: join(fotos, `${t.nome}-${t.visao.nome}.png`), fullPage: t.arquivo !== "telas.html" });
          faltas.push(...erros.map((f) => `${t.nome}, ${t.visao.nome}: ${f}`));
          await pagina.close();
        }
      }),
    );
  } finally {
    await navegador.close();
  }
  return { faltas, telas };
}
