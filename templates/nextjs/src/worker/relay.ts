import type { Logger } from "pino";
import { errorFields } from "@/kernel/errors";
import { type ClaimedMessage, MAX_ATTEMPTS, type Settlement } from "@/kernel/outbox";

export type Delivery =
  | { status: "delivered" }
  | { status: "failed"; reason: string }
  /** Repetir não resolve: vai direto para DEAD. */
  | { status: "refused"; reason: string }
  | { status: "credential_rejected" };

/** `credential` só vem preenchida quando a mensagem tem autor. Quem recebe descarta repetição pelo `message.id`. */
export type DeliveryHandler = (message: ClaimedMessage, credential: string | null) => Promise<Delivery>;

export interface RelayDeps {
  handlers: Readonly<Record<string, DeliveryHandler>>;
  listOrganizations(): Promise<string[]>;
  claimDue(organizationId: string): Promise<ClaimedMessage[]>;
  settle(message: ClaimedMessage, settlement: Settlement): Promise<void>;
  readCredential(organizationId: string, userId: string): Promise<string | null>;
  dropCredential(organizationId: string, userId: string): Promise<void>;
  dropExpiredCredentials(organizationId: string): Promise<void>;
  log: Logger;
  random?: () => number;
}

const BASE_DELAY_MS = 5_000;
const MAX_DELAY_MS = 60 * 60 * 1_000;

/** Espera crescente, com sorteio para as mensagens que falharam juntas não voltarem juntas. */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(BASE_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS);
  return Math.round(ceiling * (0.5 + random() * 0.5));
}

/** Uma volta por todas as organizações com trabalho. Devolve quantas mensagens foram tomadas. */
export async function relayOnce(deps: RelayDeps): Promise<number> {
  let claimed = 0;
  for (const organizationId of await deps.listOrganizations()) claimed += await relayOrganization(deps, organizationId);
  return claimed;
}

/** O problema de uma organização não pode parar a fila das outras: vira log e devolve zero. */
export async function relayOrganization(deps: RelayDeps, organizationId: string): Promise<number> {
  try {
    await deps.dropExpiredCredentials(organizationId);
    const messages = await deps.claimDue(organizationId);
    for (const message of messages) await deliver(deps, message);
    return messages.length;
  } catch (error) {
    deps.log.error({ organizationId, ...errorFields(error) }, "outbox.organization_failed");
    return 0;
  }
}

/** Repete a volta até a fila esvaziar ou o tempo acabar. O que sobrar fica para a próxima entrega. */
export async function drain(round: () => Promise<number>, budgetMs: number): Promise<number> {
  const deadline = Date.now() + budgetMs;
  let total = 0;
  let claimed: number;
  do {
    claimed = await round();
    total += claimed;
  } while (claimed > 0 && Date.now() < deadline);
  return total;
}

async function deliver(deps: RelayDeps, message: ClaimedMessage): Promise<void> {
  const delivery = await attempt(deps, message);
  const settlement = toSettlement(delivery, message.attempts, deps.random);
  if (settlement.status === "RELEASED" && message.authorUserId) {
    await deps.dropCredential(message.organizationId, message.authorUserId);
  }
  await deps.settle(message, settlement);
  const { id, topic, organizationId, attempts } = message;
  const level = settlement.status === "DEAD" ? "error" : "info";
  const reason = "reason" in delivery ? delivery.reason : undefined;
  deps.log[level](
    { outboxId: id, topic, organizationId, attempts, status: settlement.status, reason },
    "outbox.settled",
  );
}

async function attempt(deps: RelayDeps, message: ClaimedMessage): Promise<Delivery> {
  const handler = deps.handlers[message.topic];
  if (!handler) return { status: "refused", reason: "unknown_topic" };
  try {
    const { authorUserId, organizationId } = message;
    const credential = authorUserId ? await deps.readCredential(organizationId, authorUserId) : null;
    if (authorUserId && !credential) return { status: "credential_rejected" };
    return await handler(message, credential);
  } catch (error) {
    deps.log.warn({ outboxId: message.id, topic: message.topic, ...errorFields(error) }, "outbox.delivery_failed");
    return { status: "failed", reason: "unexpected_error" };
  }
}

function toSettlement(delivery: Delivery, attempts: number, random?: () => number): Settlement {
  switch (delivery.status) {
    case "delivered":
      return { status: "DONE" };
    case "credential_rejected":
      return { status: "RELEASED" };
    case "refused":
      return { status: "DEAD", reason: delivery.reason };
    case "failed":
      return attempts >= MAX_ATTEMPTS
        ? { status: "DEAD", reason: delivery.reason }
        : { status: "RETRY", reason: delivery.reason, delayMs: retryDelayMs(attempts, random) };
  }
}
