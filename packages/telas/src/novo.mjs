import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

export function novo(pasta) {
  if (existsSync(pasta) && readdirSync(pasta).length > 0) throw new Error(`A pasta ${pasta} já tem arquivos. Escolha uma pasta nova.`);
  cpSync(join(RAIZ, "inicio"), pasta, { recursive: true });
  cpSync(join(RAIZ, "guia"), join(pasta, "guia"), { recursive: true });
  const { version } = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
  const arquivo = join(pasta, "package.json");
  writeFileSync(arquivo, readFileSync(arquivo, "utf8").replace("VERSAO", version));
}
