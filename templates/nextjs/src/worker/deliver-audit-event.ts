import { AdaflowApiError, AdaflowClient } from "@adaflow/sdk";
import { z } from "zod";
import { AUDIT_EVENTS, type AuditEventKind } from "@/kernel/audit";
import type { Delivery, DeliveryHandler } from "./relay";

const TIMEOUT_MS = 10_000;

const payloadSchema = z.object({
  kind: z.string().refine((kind): kind is AuditEventKind => Object.hasOwn(AUDIT_EVENTS, kind)),
  subjectId: z.string(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  occurredAt: z.iso.datetime(),
});

export function deliverAuditEvent(options: { gatewayUrl: string; app: string; fetch?: typeof fetch }): DeliveryHandler {
  return async (message, credential) => {
    if (!credential) return { status: "credential_rejected" };
    const payload = payloadSchema.safeParse(message.payload);
    if (!payload.success) return { status: "refused", reason: "invalid_payload" };
    const { kind, subjectId, metadata, occurredAt } = payload.data;
    const { action, label, resource } = AUDIT_EVENTS[kind];
    const client = new AdaflowClient({
      jwt: credential,
      baseUrl: options.gatewayUrl,
      timeoutMs: TIMEOUT_MS,
      fetch: options.fetch,
    });
    try {
      const result = await client.governance.track(
        // O id da mensagem é o eventId: o Adaflow descarta a entrega repetida.
        { eventId: message.id, action, actionLabel: label, resource, metadata: { ...metadata, subjectId }, occurredAt },
        { app: options.app },
      );
      return result.rejected.length > 0 ? { status: "refused", reason: "event_rejected" } : { status: "delivered" };
    } catch (error) {
      return fromError(error);
    }
  };
}

function fromError(error: unknown): Delivery {
  if (!(error instanceof AdaflowApiError)) return { status: "failed", reason: "network" };
  if (error.status === 401) return { status: "credential_rejected" };
  const reason = `http_${error.status}`;
  return error.status === 400 || error.status === 422 ? { status: "refused", reason } : { status: "failed", reason };
}
