import { setTimeout as sleep } from "node:timers/promises";
import { assertDatabaseReady, closeDatabase } from "@/kernel/db";
import { getEnv } from "@/kernel/env";
import { errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { relayOnce } from "./relay";
import { relayDeps } from "./relay-deps";

const IDLE_MS = 2_000;

async function main(): Promise<void> {
  getEnv();
  await assertDatabaseReady();
  const log = logger();
  const stop = new AbortController();
  // Termina a volta em andamento antes de sair; o que sobrar volta à fila pelo prazo da tomada.
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

  const deps = relayDeps();
  log.info("worker.started");
  while (!stop.signal.aborted) {
    const claimed = await relayOnce(deps).catch((error: unknown) => {
      log.error(errorFields(error), "worker.round_failed");
      return 0;
    });
    // catch-sem-log: a espera interrompida pelo encerramento rejeita de propósito.
    if (claimed === 0) await sleep(IDLE_MS, undefined, { signal: stop.signal }).catch(() => undefined);
  }
  await closeDatabase();
  log.info("worker.stopped");
}

main().catch((error: unknown) => {
  logger().fatal(errorFields(error), "worker.crashed");
  if (error instanceof Error && error.name === "EnvError") console.error(error.message);
  process.exitCode = 1;
});
