import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lerCodigo } from "./codigo.mjs";
import { conferirCodigo, conferirEstados, conferirExemplo } from "./regras.mjs";

const HALLMARK = fileURLToPath(new URL("../vendor/hallmark/sloplint.mjs", import.meta.url));

function conferirHallmark(pasta) {
  const r = spawnSync(process.execPath, [HALLMARK, join(pasta, "src"), "--scope", "app"], { encoding: "utf8" });
  return `${r.stdout}${r.stderr}`
    .split("\n")
    // A regra 20 pede o carimbo da própria skill no CSS, que aqui é gerado pelo tema.
    .filter((l) => /^\s+FAIL (?!20\b)/.test(l))
    .map((l) => `Hallmark: ${l.trim()}`);
}

export async function conferir(pasta) {
  const arquivos = lerCodigo(pasta);
  const faltas = [...conferirCodigo(arquivos), ...conferirExemplo(arquivos), ...conferirHallmark(pasta)];
  const { conferirNoNavegador } = await import("./navegador.mjs");
  const desenho = await conferirNoNavegador(join(pasta, "pronto"), join(pasta, "fotos"));
  if (desenho) faltas.push(...desenho.faltas, ...conferirEstados(desenho.telas));
  return { faltas, semNavegador: desenho === null };
}
