import { execFileSync } from "node:child_process";
import { chmodSync, realpathSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

try {
  // Só na raiz do próprio repositório: dentro de um monorepo, isto trocaria os hooks dele.
  if (realpathSync.native(git("rev-parse", "--show-toplevel")) === realpathSync.native(process.cwd())) {
    git("config", "core.hooksPath", ".githooks");
    for (const hook of ["pre-commit", "commit-msg", "pre-push"]) chmodSync(`.githooks/${hook}`, 0o755);
  }
} catch {
  console.warn("Hooks não ativados: sem repositório git. Depois do git init, rode: node tools/setup-hooks.mjs");
}
