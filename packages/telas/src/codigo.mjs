import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

export function lerCodigo(pasta) {
  return readdirSync(join(pasta, "src"), { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && /\.(tsx?|css)$/.test(e.name))
    .map((e) => join(e.parentPath ?? e.path, e.name))
    .map((c) => ({ caminho: relative(pasta, c).replaceAll("\\", "/"), texto: readFileSync(c, "utf8") }));
}
