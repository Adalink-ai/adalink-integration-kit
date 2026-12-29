import { describe, expect, it, vi } from "vitest";
import { newId } from "@/kernel/ids";
import { createLogger } from "@/kernel/logger";
import { type ClaimedMessage, MAX_ATTEMPTS } from "@/kernel/outbox";
import { type Delivery, drain, type RelayDeps, relayOnce, retryDelayMs } from "./relay";

const messageOf = (overrides: Partial<ClaimedMessage> = {}): ClaimedMessage => ({
  id: newId(),
  organizationId: newId(),
  topic: "tema",
  payload: {},
  authorUserId: null,
  attempts: 1,
  ...overrides,
});

function relayWith(message: ClaimedMessage, handler: () => Promise<Delivery>, overrides: Partial<RelayDeps> = {}) {
  const deps = {
    handlers: { tema: vi.fn(handler) },
    listOrganizations: () => Promise.resolve([message.organizationId]),
    claimDue: vi.fn(() => Promise.resolve([message])),
    settle: vi.fn(() => Promise.resolve()),
    readCredential: () => Promise.resolve("jwt-da-autora"),
    dropCredential: vi.fn(() => Promise.resolve()),
    dropExpiredCredentials: () => Promise.resolve(),
    log: createLogger("silent"),
    random: () => 1,
    ...overrides,
  };
  return deps;
}

describe("entrega da fila de saída", () => {
  it("marca como entregue e não pede credencial para mensagem sem autor", async () => {
    const message = messageOf();
    const deps = relayWith(message, () => Promise.resolve({ status: "delivered" }));
    expect(await relayOnce(deps)).toBe(1);
    expect(deps.handlers.tema).toHaveBeenCalledWith(message, null);
    expect(deps.settle).toHaveBeenCalledWith(message, { status: "DONE" });
  });

  it("entrega com a credencial do autor", async () => {
    const message = messageOf({ authorUserId: newId() });
    const deps = relayWith(message, () => Promise.resolve({ status: "delivered" }));
    await relayOnce(deps);
    expect(deps.handlers.tema).toHaveBeenCalledWith(message, "jwt-da-autora");
  });

  it("tenta de novo com espera crescente e desiste na última tentativa", async () => {
    const failed = () => Promise.resolve<Delivery>({ status: "failed", reason: "http_503" });
    const third = messageOf({ attempts: 3 });
    const deps = relayWith(third, failed);
    await relayOnce(deps);
    expect(deps.settle).toHaveBeenCalledWith(third, { status: "RETRY", reason: "http_503", delayMs: 20_000 });

    const last = messageOf({ attempts: MAX_ATTEMPTS });
    const lastDeps = relayWith(last, failed);
    await relayOnce(lastDeps);
    expect(lastDeps.settle).toHaveBeenCalledWith(last, { status: "DEAD", reason: "http_503" });
  });

  it("não repete o que foi recusado nem tema sem tratador", async () => {
    const refused = messageOf();
    const deps = relayWith(refused, () => Promise.resolve({ status: "refused", reason: "http_400" }));
    await relayOnce(deps);
    expect(deps.settle).toHaveBeenCalledWith(refused, { status: "DEAD", reason: "http_400" });

    const unknown = messageOf({ topic: "outro" });
    const unknownDeps = relayWith(unknown, () => Promise.resolve({ status: "delivered" }));
    await relayOnce(unknownDeps);
    expect(unknownDeps.settle).toHaveBeenCalledWith(unknown, { status: "DEAD", reason: "unknown_topic" });
  });

  it("descarta a credencial recusada e devolve a mensagem à espera do autor", async () => {
    const message = messageOf({ authorUserId: newId() });
    const deps = relayWith(message, () => Promise.resolve({ status: "credential_rejected" }));
    await relayOnce(deps);
    expect(deps.dropCredential).toHaveBeenCalledWith(message.organizationId, message.authorUserId);
    expect(deps.settle).toHaveBeenCalledWith(message, { status: "RELEASED" });
  });

  it("nunca chama o tratador sem a credencial do autor", async () => {
    const message = messageOf({ authorUserId: newId() });
    const noCredential = { readCredential: () => Promise.resolve(null) };
    const deps = relayWith(message, () => Promise.resolve({ status: "delivered" }), noCredential);
    await relayOnce(deps);
    expect(deps.handlers.tema).not.toHaveBeenCalled();
    expect(deps.settle).toHaveBeenCalledWith(message, { status: "RELEASED" });
  });

  it("trata exceção como falha temporária", async () => {
    const message = messageOf();
    const deps = relayWith(message, () => Promise.reject(new Error("inesperado")));
    await relayOnce(deps);
    expect(deps.settle).toHaveBeenCalledWith(message, expect.objectContaining({ status: "RETRY" }));
  });

  it("segue para a próxima organização quando uma falha", async () => {
    const message = messageOf();
    const claimDue = vi.fn(() => Promise.resolve([message])).mockRejectedValueOnce(new Error("banco"));
    const deps = relayWith(message, () => Promise.resolve({ status: "delivered" }), {
      listOrganizations: () => Promise.resolve([newId(), message.organizationId]),
      claimDue,
    });
    expect(await relayOnce(deps)).toBe(1);
  });
});

describe("espera entre tentativas", () => {
  it("dobra a cada vez, para em uma hora e varia com o sorteio", () => {
    expect(retryDelayMs(1, () => 1)).toBe(5_000);
    expect(retryDelayMs(2, () => 1)).toBe(10_000);
    expect(retryDelayMs(30, () => 1)).toBe(3_600_000);
    expect(retryDelayMs(1, () => 0)).toBe(2_500);
    expect(retryDelayMs(1)).toBeGreaterThanOrEqual(2_500);
  });
});

describe("esvaziar a fila", () => {
  it("repete enquanto houver mensagem e soma o que tomou", async () => {
    const round = vi
      .fn<() => Promise<number>>()
      .mockResolvedValueOnce(20)
      .mockResolvedValueOnce(3)
      .mockResolvedValue(0);
    expect(await drain(round, 1_000)).toBe(23);
    expect(round).toHaveBeenCalledTimes(3);
  });

  it("para quando o tempo acaba, mesmo com mensagem na fila", async () => {
    const round = vi.fn(() => Promise.resolve(20));
    expect(await drain(round, 0)).toBe(20);
    expect(round).toHaveBeenCalledOnce();
  });
});
