import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { validEnv } from "./tests/support/env";

const databaseUrl = `postgresql://app_runtime:app_runtime@127.0.0.1:${process.env.POSTGRES_PORT ?? "54320"}/app_test`;

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    env: { ...validEnv, DATABASE_URL: databaseUrl },
    // Um banco só: arquivos em paralelo disputariam as mesmas linhas da fila.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
