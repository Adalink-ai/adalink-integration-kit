import { describe, expect, it, vi } from "vitest";
import { newId } from "@/kernel/ids";
import type { ClaimedMessage } from "@/kernel/outbox";
import { deliverAuditEvent } from "./deliver-audit-event";

const message: ClaimedMessage = {
  id: newId(),
  organizationId: newId(),
  topic: "audit.event",
  payload: { kind: "noteCreated", subjectId: newId(), occurredAt: "2026-01-10T12:00:00.000Z" },
  authorUserId: newId(),
  attempts: 1,
};

function deliver(
  answer: () => Promise<Response>,
  overrides: Partial<ClaimedMessage> = {},
  credential: string | null = "jwt",
) {
  const fetchMock = vi.fn<typeof fetch>(answer);
  const handler = deliverAuditEvent({ gatewayUrl: "https://gateway.test", app: "app-de-teste", fetch: fetchMock });
  return { fetchMock, result: handler({ ...message, ...overrides }, credential) };
}

const accepted = () => Promise.resolve(Response.json({ accepted: 1, duplicated: 0, rejected: [] }));
const status = (code: number) => () => Promise.resolve(Response.json({ message: "x" }, { status: code }));

describe("entrega de auditoria ao Adaflow", () => {
  it("usa o JWT do autor, o id da mensagem como eventId e a hora original", async () => {
    const { fetchMock, result } = deliver(accepted);
    expect(await result).toEqual({ status: "delivered" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://gateway.test/v1/audit/events/batch");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer jwt");
    expect(await new Request(url, init).json()).toMatchObject({
      events: [
        {
          eventId: message.id,
          app: "app-de-teste",
          action: "app.nota.criada",
          actionLabel: "Nota criada",
          occurredAt: "2026-01-10T12:00:00.000Z",
        },
      ],
    });
  });

  it("não envia sem a credencial do autor", async () => {
    const { fetchMock, result } = deliver(accepted, {}, null);
    expect(await result).toEqual({ status: "credential_rejected" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [401, { status: "credential_rejected" }],
    [400, { status: "refused", reason: "http_400" }],
    [429, { status: "failed", reason: "http_429" }],
    [503, { status: "failed", reason: "http_503" }],
  ])("trata a resposta %i", async (code, expected) => {
    expect(await deliver(status(code)).result).toEqual(expected);
  });

  it("tenta de novo em falha de rede", async () => {
    const { result } = deliver(() => Promise.reject(new TypeError("fetch failed")));
    expect(await result).toEqual({ status: "failed", reason: "network" });
  });

  it("não repete evento recusado nem conteúdo fora do formato", async () => {
    const rejected = () =>
      Promise.resolve(Response.json({ accepted: 0, duplicated: 0, rejected: [{ index: 0, reason: "x" }] }));
    expect(await deliver(rejected).result).toEqual({ status: "refused", reason: "event_rejected" });
    expect(await deliver(accepted, { payload: { kind: "toString" } }).result).toEqual({
      status: "refused",
      reason: "invalid_payload",
    });
  });
});
