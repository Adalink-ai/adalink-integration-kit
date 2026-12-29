import { AUDIT_TOPIC } from "@/kernel/audit";
import { listOrganizationsWithWork, withTenant } from "@/kernel/db";
import { dropCredential, dropExpiredCredentials, readCredential } from "@/kernel/delivery-credentials";
import { getEnv } from "@/kernel/env";
import { logger } from "@/kernel/logger";
import { claimDue, settle } from "@/kernel/outbox";
import { deliverAuditEvent } from "./deliver-audit-event";
import type { RelayDeps } from "./relay";

/** Os tratadores de cada tópico. O worker, a entrega depois da resposta e a rotina agendada usam os mesmos. */
export function relayDeps(): RelayDeps {
  const env = getEnv();
  return {
    handlers: {
      [AUDIT_TOPIC]: deliverAuditEvent({ gatewayUrl: env.ADAFLOW_GATEWAY_URL, app: env.ADAFLOW_APP_SLUG }),
    },
    listOrganizations: listOrganizationsWithWork,
    claimDue,
    settle,
    readCredential,
    dropCredential: (organizationId, userId) => withTenant(organizationId, (tx) => dropCredential(tx, userId)),
    dropExpiredCredentials,
    log: logger(),
  };
}
