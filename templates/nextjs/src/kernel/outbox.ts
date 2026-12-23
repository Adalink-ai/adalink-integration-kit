import type { Prisma } from "@/generated/prisma/client";
import { type TenantTransaction, withTenant } from "./db";

export const MAX_ATTEMPTS = 12;
const BATCH_SIZE = 20;
const LEASE_SECONDS = 60;
/** O Adaflow recusa evento de auditoria com mais de 7 dias. */
const EXPIRES_AFTER_DAYS = 7;

export interface NewOutboxMessage {
  id: string;
  organizationId: string;
  topic: string;
  payload: Prisma.InputJsonObject;
  /** Informe quando quem recebe tira o autor da credencial: a mensagem só sai com a desta pessoa. */
  authorUserId?: string;
}

export interface ClaimedMessage {
  id: string;
  organizationId: string;
  topic: string;
  payload: unknown;
  authorUserId: string | null;
  attempts: number;
}

export type Settlement =
  | { status: "DONE" }
  | { status: "DEAD"; reason: string }
  | { status: "RETRY"; reason: string; delayMs: number }
  /** A credencial foi recusada: a tentativa não conta, a mensagem espera a pessoa voltar. */
  | { status: "RELEASED" };

/** Grava a entrega na transação da mudança: ou as duas acontecem, ou nenhuma. */
export async function enqueue(tx: TenantTransaction, message: NewOutboxMessage): Promise<void> {
  await tx.outboxMessage.create({ data: message });
}

/**
 * Toma as mensagens vencidas. SKIP LOCKED deixa dois workers trabalharem juntos, e o prazo em next_attempt_at
 * devolve sozinho a mensagem de um worker que morreu no meio.
 */
export async function claimDue(organizationId: string): Promise<ClaimedMessage[]> {
  return withTenant(organizationId, async (tx) => {
    await tx.$executeRaw`
      UPDATE outbox SET status = 'DEAD', last_error = 'expired'
      WHERE status = 'PENDING' AND next_attempt_at <= now()
        AND (attempts >= ${MAX_ATTEMPTS} OR created_at < now() - make_interval(days => ${EXPIRES_AFTER_DAYS}))`;
    return tx.$queryRaw<ClaimedMessage[]>`
      WITH due AS (
        SELECT o.id FROM outbox o
        WHERE o.status = 'PENDING' AND o.next_attempt_at <= now()
          AND (o.author_user_id IS NULL OR EXISTS (
            SELECT 1 FROM delivery_credentials c
            WHERE c.organization_id = o.organization_id AND c.user_id = o.author_user_id AND c.expires_at > now()))
        ORDER BY o.next_attempt_at
        LIMIT ${BATCH_SIZE}
        FOR UPDATE OF o SKIP LOCKED
      )
      UPDATE outbox SET attempts = attempts + 1, next_attempt_at = now() + make_interval(secs => ${LEASE_SECONDS})
      FROM due WHERE outbox.id = due.id
      RETURNING outbox.id, outbox.organization_id AS "organizationId", outbox.topic, outbox.payload,
        outbox.author_user_id AS "authorUserId", outbox.attempts`;
  });
}

/** Compara `attempts`: um worker lento não desfaz o resultado de quem tomou a mensagem depois dele. */
export async function settle(message: ClaimedMessage, settlement: Settlement): Promise<void> {
  await withTenant(message.organizationId, async (tx) => {
    await tx.outboxMessage.updateMany({
      where: { id: message.id, status: "PENDING", attempts: message.attempts },
      data: settlementData(settlement),
    });
  });
}

function settlementData(settlement: Settlement): Prisma.OutboxMessageUpdateManyMutationInput {
  switch (settlement.status) {
    case "DONE":
      return { status: "DONE", lastError: null };
    case "DEAD":
      return { status: "DEAD", lastError: settlement.reason };
    case "RETRY":
      return { lastError: settlement.reason, nextAttemptAt: new Date(Date.now() + settlement.delayMs) };
    case "RELEASED":
      return { lastError: "credential_rejected", nextAttemptAt: new Date(), attempts: { decrement: 1 } };
  }
}

export interface DeadMessage {
  id: string;
  topic: string;
  attempts: number;
  lastError: string | null;
  createdAt: Date;
}

export async function listDead(organizationId: string): Promise<DeadMessage[]> {
  return withTenant(organizationId, (tx) =>
    tx.outboxMessage.findMany({
      where: { status: "DEAD" },
      select: { id: true, topic: true, attempts: true, lastError: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  );
}

export async function retryDead(organizationId: string, id: string): Promise<boolean> {
  return withTenant(organizationId, async (tx) => {
    const { count } = await tx.outboxMessage.updateMany({
      where: { id, status: "DEAD" },
      data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() },
    });
    return count === 1;
  });
}
