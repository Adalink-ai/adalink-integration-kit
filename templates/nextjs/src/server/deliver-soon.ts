import { after } from "next/server";
import { errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { drain, relayOrganization } from "@/worker/relay";
import { relayDeps } from "@/worker/relay-deps";

const BUDGET_MS = 20_000;

/**
 * Entrega a fila da organização assim que a resposta sai, sem a pessoa esperar. A mensagem já está gravada: se o
 * processo morrer no meio, o worker ou a rotina agendada entrega depois.
 */
export function deliverSoon(organizationId: string): void {
  after(async () => {
    try {
      const deps = relayDeps();
      await drain(() => relayOrganization(deps, organizationId), BUDGET_MS);
    } catch (error) {
      logger().error({ organizationId, ...errorFields(error) }, "outbox.deliver_soon_failed");
    }
  });
}
