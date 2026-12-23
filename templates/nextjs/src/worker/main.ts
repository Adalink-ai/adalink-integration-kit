import { setTimeout as sleep } from "node:timers/promises";
import { AUDIT_TOPIC } from "@/kernel/audit";
import { assertDatabaseReady, closeDatabase, listOrganizationsWithWork, withTenant } from "@/kernel/db";
import { dropCredential, dropExpiredCredentials, readCredential } from "@/kernel/delivery-credentials";
import { getEnv } from "@/kernel/env";
import { errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { claimDue, settle } from "@/kernel/outbox";
import { deliverAuditEvent } from "./deliver-audit-event";
import { type RelayDeps, relayOnce } from "./relay";

const IDLE_MS = 2_000;

async function main(): Promise<void> {
  const env = getEnv();
  await assertDatabaseReady();
  const log = logger();
  const stop = new AbortController();
  // Termina a volta em andamento antes de sair; o que sobrar volta à fila pelo prazo da tomada.
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop.abort());

  const deps: RelayDeps = {
    handlers: {
      [AUDIT_TOPIC]: deliverAuditEvent({ gatewayUrl: env.ADAFLOW_GATEWAY_URL, app: env.ADAFLOW_APP_SLUG }),
    },
    listOrganizations: listOrganizationsWithWork,
    claimDue,
    settle,
    readCredential,
    dropCredential: (organizationId, userId) => withTenant(organizationId, (tx) => dropCredential(tx, userId)),
    dropExpiredCredentials,
    log,
  };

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
