import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Migração usa o dono das tabelas. A aplicação usa DATABASE_URL, com um usuário sem esse poder.
  datasource: { url: process.env.DATABASE_MIGRATION_URL ?? "" },
});
