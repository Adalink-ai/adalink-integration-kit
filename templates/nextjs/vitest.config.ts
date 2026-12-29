import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { validEnv } from "./tests/support/env";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "tools/**/*.test.ts"],
    // O lint dentro do teste de camadas carrega o projeto inteiro na primeira vez.
    testTimeout: 60_000,
    env: validEnv,
    coverage: {
      include: ["src/**/*.{ts,tsx}", "tools/gates/*.mjs", "tools/commit-msg.mjs"],
      // Só o que a suíte de integração prova contra o Postgres, pontos de entrada e o que é só repasse.
      exclude: [
        "src/generated/**",
        "src/cli/**",
        "src/worker/main.ts",
        "src/instrumentation.ts",
        "src/app/**/{layout,page}.tsx",
        "src/kernel/{db,outbox,audit,delivery-credentials}.ts",
        "src/modules/*/application/ports.ts",
        "src/modules/*/infrastructure/{*-store,*-unit-of-work,organization-settings}.ts",
        "tools/gates/run.mjs",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        "src/modules/*/{domain,application}/**": { lines: 100, functions: 100, branches: 100, statements: 100 },
        "src/components/**": { lines: 90, functions: 90, branches: 90, statements: 90 },
      },
    },
  },
});
