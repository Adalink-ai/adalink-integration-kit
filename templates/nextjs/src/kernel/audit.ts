import { defineAuditEvents } from "@adaflow/sdk";
import type { Principal } from "./access";
import type { TenantTransaction } from "./db";
import { newId } from "./ids";
import { enqueue } from "./outbox";

/** Catálogo da trilha. O SDK valida na importação: ação fora do formato derruba a subida, não a entrega. */
export const AUDIT_EVENTS = defineAuditEvents("app", {
  noteCreated: { action: "app.nota.criada", label: "Nota criada", resource: "Nota" },
}).specs;

export type AuditEventKind = keyof typeof AUDIT_EVENTS;

export interface AuditEntry {
  kind: AuditEventKind;
  subjectId: string;
  /** Contagem, situação, id. Conteúdo, nome e e-mail nunca entram na trilha. */
  metadata?: Record<string, string | number | boolean>;
  occurredAt: Date;
}

export interface AuditTrail {
  record(entry: AuditEntry): Promise<void>;
}

export const AUDIT_TOPIC = "audit.event";

/** Grava a trilha local e a entrega ao Adaflow na mesma transação da mudança. */
export function auditTrail(tx: TenantTransaction, principal: Principal): AuditTrail {
  return {
    async record({ kind, subjectId, occurredAt, metadata = {} }) {
      const { action, resource } = AUDIT_EVENTS[kind];
      const { organizationId, userId } = principal;
      const id = newId();
      await tx.auditLog.create({
        data: { id, organizationId, actorUserId: userId, action, resource, subjectId, metadata, occurredAt },
      });
      await enqueue(tx, {
        id,
        organizationId,
        topic: AUDIT_TOPIC,
        payload: { kind, subjectId, metadata, occurredAt: occurredAt.toISOString() },
        authorUserId: userId,
      });
    },
  };
}
