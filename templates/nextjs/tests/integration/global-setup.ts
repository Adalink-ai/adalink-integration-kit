import { spawnSync } from "node:child_process";

const PORT = process.env.POSTGRES_PORT ?? "54320";
const MIGRATION_URL = `postgresql://app_migrator:app_migrator@127.0.0.1:${PORT}/app_test`;

/** Aplica as migrações no banco app_test, criado por prisma/bootstrap.sql. Nunca apaga nada nem lê o .env. */
export default function setup(): void {
  const { status } = spawnSync("pnpm", ["exec", "prisma", "migrate", "deploy"], {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, DATABASE_MIGRATION_URL: MIGRATION_URL },
  });
  if (status !== 0) throw new Error("Migrações não aplicadas. O banco está no ar? Rode: docker compose up -d --wait");
}
