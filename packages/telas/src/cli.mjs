#!/usr/bin/env node
import { statSync } from "node:fs";
import { relative, resolve } from "node:path";

const AJUDA = `Uso:
  npx @adaflow/telas novo <pasta>       cria o projeto das telas (depois: cd <pasta> && npm install)
  npx telas montar [pasta]              gera pronto/telas.html, pronto/design-system.html e pronto/codigo.md
  npx telas conferir [pasta]            monta, confere e guarda fotos em fotos/

Leia guia/COMECE-AQUI.md no projeto criado.`;

const [comando, alvo] = process.argv.slice(2);
const pasta = resolve(alvo ?? ".");

async function montarEContar() {
  const { montar } = await import("./montar.mjs");
  for (const arquivo of await montar(pasta)) {
    console.log(`${relative(process.cwd(), arquivo)} (${(statSync(arquivo).size / 1024 / 1024).toFixed(1)} MB)`);
  }
}

try {
  if (comando === "novo" && alvo) {
    const { novo } = await import("./novo.mjs");
    novo(pasta);
    console.log(`Projeto criado em ${alvo}.\nAgora: cd ${alvo} && npm install, e leia guia/COMECE-AQUI.md.`);
  } else if (comando === "montar") {
    await montarEContar();
  } else if (comando === "conferir") {
    await montarEContar();
    const { conferir } = await import("./conferir.mjs");
    const { faltas, semNavegador } = await conferir(pasta);
    for (const f of faltas) console.log(`- ${f}`);
    if (semNavegador) console.log("Não achei o Chrome (use CHROME_PATH): as telas não foram abertas nem fotografadas.");
    console.log(faltas.length ? `${faltas.length} pontos para corrigir.` : "Nenhum ponto para corrigir. Olhe as fotos em fotos/ antes de entregar.");
    process.exitCode = faltas.length || semNavegador ? 1 : 0;
  } else {
    console.log(AJUDA);
    process.exitCode = comando ? 1 : 0;
  }
} catch (erro) {
  console.error(erro.errors?.map((e) => `${e.location?.file ?? ""}:${e.location?.line ?? ""} ${e.text}`).join("\n") ?? erro.message);
  process.exitCode = 1;
}
