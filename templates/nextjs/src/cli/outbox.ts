import { closeDatabase } from "@/kernel/db";
import { EnvError } from "@/kernel/env";
import { isUuid } from "@/kernel/ids";
import { listDead, retryDead } from "@/kernel/outbox";

const USAGE = `Uso:
  pnpm outbox list <uuid da organização>
  pnpm outbox retry <uuid da organização> <id da mensagem>`;

async function main([command, organizationId, messageId]: string[]): Promise<void> {
  if (command === "list" && isUuid(organizationId)) {
    console.table(await listDead(organizationId));
  } else if (command === "retry" && isUuid(organizationId) && isUuid(messageId)) {
    const found = await retryDead(organizationId, messageId);
    console.log(found ? "Mensagem devolvida à fila." : "Nenhuma mensagem DEAD com esse id.");
  } else {
    console.error(USAGE);
    process.exitCode = 1;
  }
}

main(process.argv.slice(2))
  .catch((error: unknown) => {
    console.error(error instanceof EnvError ? error.message : error);
    process.exitCode = 1;
  })
  .finally(closeDatabase);
