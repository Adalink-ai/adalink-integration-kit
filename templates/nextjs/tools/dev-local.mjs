import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const shell = process.platform === "win32";

function run(command, args) {
  const { status } = spawnSync(command, args, { stdio: "inherit", shell });
  if (status !== 0) process.exit(status ?? 1);
}

if (!existsSync(".env")) {
  const secret = () => randomBytes(32).toString("base64url");
  const example = readFileSync(".env.example", "utf8");
  writeFileSync(
    ".env",
    example.replace(/^(DATA_ENCRYPTION_KEY|ADAFLOW_SESSION_SECRET)=$/gm, (line) => line + secret()),
  );
  console.log(".env criado, com segredos novos.");
}
process.loadEnvFile(".env");
if (!["localhost", "127.0.0.1"].includes(new URL(process.env.DATABASE_URL).hostname)) {
  console.error("dev:local só roda com o banco nesta máquina. Confira DATABASE_URL no .env.");
  process.exit(1);
}

run("docker", ["compose", "up", "-d", "--wait"]);
run("pnpm", ["db:migrate"]);

const children = ["dev", "dev:worker"].map((script) => spawn("pnpm", [script], { stdio: "inherit", shell }));
const stop = () => children.forEach((child) => child.kill());
process.on("SIGINT", stop);
children.forEach((child) => child.on("exit", stop));
