import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { conferirAcabamento, juntarRepetidas } from "./regras.mjs";

const CAMINHOS = [
  process.env.CHROME_PATH,
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
];

/** O Chromium que o espaço de trabalho da Adalink já traz, baixado pelo Playwright de Python. */
function doEspacoDeTrabalho(raiz = "/opt/adalink-browser/ms-playwright") {
  if (!existsSync(raiz)) return undefined;
  return readdirSync(raiz)
    .flatMap((v) => ["chrome-linux/headless_shell", "chrome-linux/chrome"].map((c) => join(raiz, v, c)))
    .find((c) => existsSync(c));
}

async function abrirNavegador() {
  const executablePath = CAMINHOS.find((c) => c && existsSync(c)) ?? doEspacoDeTrabalho();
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
  const desenhados = [];
  const miudas = new Set();
  const presoNaTela = (el) => {
    for (let e = el; e; e = e.parentElement) if (/fixed|sticky|absolute/.test(getComputedStyle(e).position)) return e;
    return null;
  };
  const textos = document.createTreeWalker(document.getElementById("raiz"), NodeFilter.SHOW_TEXT);
  while (textos.nextNode()) {
    const texto = textos.currentNode.textContent.trim();
    const el = textos.currentNode.parentElement;
    if (!texto || vistos.has(el) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    vistos.add(el);
    const trecho = document.createRange();
    trecho.selectNodeContents(textos.currentNode);
    const camada = presoNaTela(el);
    const corpo = Number.parseFloat(getComputedStyle(el).fontSize);
    for (const l of trecho.getClientRects()) {
      // A caixa da linha tem folga em cima e embaixo; o que se lê é a faixa do meio, do tamanho da letra.
      const meio = (l.top + l.bottom) / 2;
      if (l.width > 1) desenhados.push({ el, texto, camada, x1: l.left, x2: l.right, y1: meio - corpo * 0.36, y2: meio + corpo * 0.36 });
    }
    const caixa = el.getBoundingClientRect();
    // Nome de campo desligado também fica claro: a exceção de contraste vale para os dois.
    if (doCampoDesligado(el)) continue;
    if (caixa.width < 2 || caixa.height < 2 || el.closest("[aria-disabled=true],:disabled,[data-disabled]")) continue;
    const estilo = getComputedStyle(el);
    const chao = fundo(el);
    const [a, b] = [luz(sobre(rgba(estilo.color), chao).slice(0, 3)), luz(chao.slice(0, 3))].sort((x, y) => y - x);
    const razao = (a + 0.05) / (b + 0.05);
    if (/hidden|clip/.test(estilo.overflowX) && estilo.textOverflow !== "ellipsis" && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1) faltas.push(`"${el.textContent.trim().slice(0, 40)}" está cortado`);
    const tamanho = Number.parseFloat(estilo.fontSize);
    const minimo = tamanho >= 24 || (tamanho >= 18.66 && Number(estilo.fontWeight) >= 700) ? 3 : 4.5;
    if (razao < minimo) faltas.push(`contraste ${razao.toFixed(1)} em "${texto.slice(0, 40)}", precisa de ${minimo}`);
    if (tamanho < 12 && !miudas.has(tamanho)) {
      miudas.add(tamanho);
      faltas.push(`letra de ${tamanho} px; o mínimo é 12, ajuste a escala em src/marca.ts`);
    }
  }
  desenhados.sort((a, b) => a.y1 - b.y1);
  desenhados.forEach((a, i) => {
    for (let j = i + 1; j < desenhados.length && desenhados[j].y1 < a.y2; j += 1) {
      const b = desenhados[j];
      const [lado, alto] = [Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1)];
      if (a.el !== b.el && a.camada === b.camada && lado > 2 && alto > 2) faltas.push(`"${a.texto.slice(0, 30)}" e "${b.texto.slice(0, 30)}" estão um por cima do outro`);
    }
  });
  if (document.querySelectorAll("h1").length !== 1) faltas.push(`${document.querySelectorAll("h1").length} títulos principais, precisa de um`);
  const letra = getComputedStyle(document.querySelector("h1") ?? document.body).fontFamily.split(",")[0].replace(/["']/g, "").trim();
  if (![...document.fonts].some((f) => f.family.replace(/["']/g, "") === letra && f.status === "loaded")) faltas.push(`a letra "${letra}" não carregou; importe em src/marca.ts`);
  return [...new Set(faltas)];
}

/** Roda dentro da página: os números que separam uma tela pronta de um formulário em fundo branco. */
function medirAcabamento() {
  const visivel = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const chao = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const { backgroundColor: cor, backgroundImage } = getComputedStyle(e);
      if (backgroundImage !== "none") return "desenho";
      if (!/[,/] ?0\)$|transparent/.test(cor)) return cor;
    }
    return "sem cor";
  };
  const pontos = new Map();
  let total = 0;
  for (let y = 12; y < window.innerHeight; y += 24) {
    for (let x = 12; x < window.innerWidth; x += 24) {
      const cor = chao(document.elementFromPoint(x, y) ?? document.body);
      pontos.set(cor, (pontos.get(cor) ?? 0) + 1);
      total += 1;
    }
  }
  const letras = new Map();
  const textos = document.createTreeWalker(document.getElementById("raiz"), NodeFilter.SHOW_TEXT);
  while (textos.nextNode()) {
    const texto = textos.currentNode.textContent.trim();
    const el = textos.currentNode.parentElement;
    if (!texto || !visivel(el)) continue;
    const tamanho = Number.parseFloat(getComputedStyle(el).fontSize);
    letras.set(tamanho, (letras.get(tamanho) ?? 0) + texto.length);
  }
  const vaos = [];
  for (const linha of document.querySelectorAll("li, tbody tr, [role=row], [role=listitem]")) {
    if (!visivel(linha) || linha.closest("nav, header, [role=navigation]")) continue;
    const caixas = [];
    for (const el of linha.querySelectorAll("*")) {
      if (!visivel(el)) continue;
      const estilo = getComputedStyle(el);
      const pintado = !/[,/] ?0\)$|transparent/.test(estilo.backgroundColor) && !el.matches("td, th");
      if (pintado || el.matches("button, a, input, svg, img") || Number.parseFloat(estilo.borderInlineStartWidth) > 0) caixas.push(el.getBoundingClientRect());
      for (const no of el.childNodes) {
        if (no.nodeType !== 3 || !no.textContent.trim()) continue;
        const trecho = document.createRange();
        trecho.selectNodeContents(no);
        caixas.push(...trecho.getClientRects());
      }
    }
    let fim = Number.POSITIVE_INFINITY;
    let vao = 0;
    for (const c of caixas.filter(({ width }) => width > 1).sort((a, b) => a.left - b.left)) {
      vao = Math.max(vao, c.left - fim);
      fim = fim === Number.POSITIVE_INFINITY ? c.right : Math.max(fim, c.right);
    }
    vaos.push(Math.round(vao));
  }
  // Painel de cor com três linhas no meio parece composto e está vazio: vale a altura do que há em cada metade.
  const metades = [[], []];
  const anotar = ({ left, width, top, bottom }) => {
    if (width > 1 && bottom > 0 && top < window.innerHeight) metades[left + width / 2 < window.innerWidth / 2 ? 0 : 1].push([Math.max(top, 0), Math.min(bottom, window.innerHeight)]);
  };
  for (const el of document.querySelectorAll("#raiz *")) {
    if (!visivel(el)) continue;
    if (el.matches("button, input, svg, img, canvas")) anotar(el.getBoundingClientRect());
    for (const no of el.childNodes) {
      if (no.nodeType !== 3 || !no.textContent.trim()) continue;
      const trecho = document.createRange();
      trecho.selectNodeContents(no);
      for (const caixa of trecho.getClientRects()) anotar(caixa);
    }
  }
  const alturas = metades.map((m) => (m.length === 0 ? 0 : (Math.max(...m.map(([, b]) => b)) - Math.min(...m.map(([t]) => t))) / window.innerHeight));
  return { fundo: Math.max(...pontos.values()) / total, letras: [...letras], vaos, alturas };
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
    const assentar = (pagina) =>
      pagina.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(ok, 80))));
        window.scrollTo(0, 0);
      });
    const abrir = async (visao, arquivo, hash) => {
      const pagina = await navegador.newPage({ viewport: visao.viewport, reducedMotion: "reduce" });
      const erros = [];
      pagina.on("pageerror", (e) => erros.push(`erro no código: ${e.message.split("\n")[0]}`));
      await pagina.goto(`${pathToFileURL(resolve(pronto, arquivo)).href}#${hash}`);
      await pagina.waitForFunction(() => document.getElementById("raiz").childElementCount > 0, null, { timeout: 20_000 }).catch(() => erros.push("a página não desenhou nada"));
      await assentar(pagina);
      return { pagina, erros };
    };
    const registrar = async ({ pagina, erros }, visao, nome, { fullPage = false, trabalho = false } = {}) => {
      const medidas = await pagina.evaluate(medirPagina).catch((e) => [String(e.message)]);
      if (trabalho) medidas.push(...conferirAcabamento(await pagina.evaluate(medirAcabamento)));
      await pagina.screenshot({ path: join(fotos, `${nome}-${visao.nome}.png`), fullPage });
      faltas.push(...[...erros.splice(0), ...medidas].map((falta) => ({ onde: `${nome}, ${visao.nome}`, falta })));
    };
    const inicio = await abrir(VISOES[0], "telas.html", "");
    telas = (await inicio.pagina.evaluate(() => window.__telas)) ?? [];
    faltas.push(...inicio.erros.map((falta) => ({ onde: "telas.html", falta })));
    await inicio.pagina.close();

    // Uma página por visão, que troca de tela pelo endereço: abrir o arquivo de novo a cada foto levava minutos.
    await Promise.all(
      VISOES.flatMap((visao) => [
        (async () => {
          let aberta;
          for (const tela of telas) {
            for (const estado of tela.estados) {
              const hash = `${tela.id}/${encodeURI(estado)}/${visao.modo}/so`;
              if (aberta) {
                await aberta.pagina.evaluate((h) => { window.location.hash = h; }, hash);
                await assentar(aberta.pagina);
              } else aberta = await abrir(visao, "telas.html", hash);
              await registrar(aberta, visao, `${tela.id}-${estado.replace(/\s+/g, "-")}`, {
                // O acabamento se mede uma vez, na tela cheia: vazio, erro e espera são simples de propósito.
                trabalho: visao.nome === "claro" && estado === tela.estados[0],
              });
            }
          }
        })(),
        (async () => registrar(await abrir(visao, "design-system.html", visao.modo), visao, "design-system", { fullPage: true }))(),
      ]),
    );
  } finally {
    await navegador.close();
  }
  return { faltas: juntarRepetidas(faltas), telas };
}
