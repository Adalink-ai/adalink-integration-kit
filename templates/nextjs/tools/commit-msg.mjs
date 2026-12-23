import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MIN = 10;
const MAX = 72;
const FORBIDDEN = /^(co-authored-by|signed-off-by|claude-session):|generated with/im;

/** Devolve os problemas da mensagem; lista vazia quando está certa. */
export function commitMessageProblems(raw) {
  const lines = raw.split(/\r?\n/).filter((line) => !line.startsWith("#"));
  const subject = lines[0]?.trim() ?? "";
  if (/^(Merge|Revert|fixup!|squash!) ?/.test(subject)) return [];
  const problems = [];
  if (subject.length < MIN || subject.length > MAX) {
    problems.push(`o assunto precisa ter de ${MIN} a ${MAX} caracteres e tem ${subject.length}`);
  }
  if (subject.endsWith(".")) problems.push("o assunto não termina com ponto");
  if (FORBIDDEN.test(lines.join("\n"))) problems.push("sem linha de coautoria, assinatura ou rodapé de ferramenta");
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = commitMessageProblems(readFileSync(process.argv[2], "utf8"));
  if (problems.length > 0) {
    console.error(`Mensagem de commit recusada:\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
    process.exit(1);
  }
}
