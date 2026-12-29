import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const BINARY = /\.(png|jpe?g|gif|webp|avif|ico|pdf|woff2?)$/i;
const MAX_BYTES = 1_000_000;

/** Arquivos do repositório, ou só os do índice. Inclui os novos ainda não adicionados e respeita o .gitignore. */
export function listFiles({ staged = false } = {}) {
  const args = staged
    ? ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "--relative", "-z"]
    : ["ls-files", "--cached", "--others", "--exclude-standard", "-z"];
  return execFileSync("git", args, { encoding: "utf8" })
    .split("\0")
    .filter((path) => path && existsSync(path) && !BINARY.test(path) && statSync(path).size <= MAX_BYTES)
    .map((path) => ({ path, content: readFileSync(path, "utf8") }));
}
