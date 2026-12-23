import { spawnSync } from "node:child_process";

// Do mais rápido ao mais lento: erro de formatação aparece antes de esperar o build.
const STEPS = ["format:check", "gates", "lint", "typecheck", "test:coverage", "build"];

for (const step of STEPS) {
  console.log(`\n> ${step}`);
  const { status } = spawnSync("pnpm", ["run", "--silent", step], {
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (status !== 0) {
    console.error(`\nReprovado em "${step}". Repita só esta etapa com: pnpm ${step}`);
    process.exit(status ?? 1);
  }
}
console.log("\nTudo certo: formatação, gates, lint, tipos, testes com cobertura e build.");
