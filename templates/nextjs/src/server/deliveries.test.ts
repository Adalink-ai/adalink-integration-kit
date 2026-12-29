import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as deliveries } from "@/app/hooks/deliveries/route";
import { AUDIT_TOPIC } from "@/kernel/audit";
import { listOrganizationsWithWork } from "@/kernel/db";
import { readCredential } from "@/kernel/delivery-credentials";
import * as env from "@/kernel/env";
import { newId } from "@/kernel/ids";
import { type ClaimedMessage, claimDue, settle } from "@/kernel/outbox";
import { validEnv } from "../../tests/support/env";
import { deliverSoon } from "./deliver-soon";

const afterResponse: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => void afterResponse.push(task) }));
vi.mock("@/kernel/db");
vi.mock("@/kernel/delivery-credentials");
vi.mock("@/kernel/outbox", { spy: true });

const CRON_SECRET = "segredo-do-agendador-somente-em-testes";
const organizationId = newId();
const message: ClaimedMessage = {
  id: newId(),
  organizationId,
  topic: AUDIT_TOPIC,
  payload: { kind: "noteCreated", subjectId: newId(), occurredAt: new Date().toISOString() },
  authorUserId: newId(),
  attempts: 1,
};
const accepted = () => Response.json({ accepted: 1, duplicated: 0, rejected: [] });
const call = (authorization?: string) =>
  deliveries(new Request(`${validEnv.APP_URL}/hooks/deliveries`, { headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  afterResponse.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(accepted())),
  );
  vi.mocked(readCredential).mockResolvedValue("jwt-da-autora");
  vi.mocked(listOrganizationsWithWork).mockResolvedValue([organizationId]);
  vi.mocked(settle).mockResolvedValue();
  vi.mocked(claimDue).mockReset().mockResolvedValueOnce([message]).mockResolvedValue([]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("entrega logo depois da resposta", () => {
  it("só começa quando a resposta sai, e esvazia a fila da organização", async () => {
    deliverSoon(organizationId);
    expect(claimDue).not.toHaveBeenCalled();
    await afterResponse[0]!();
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/v1/audit/events/batch"), expect.anything());
    expect(settle).toHaveBeenCalledExactlyOnceWith(message, { status: "DONE" });
    expect(claimDue).toHaveBeenCalledTimes(2);
  });

  it("deixa a mensagem na fila quando o Adaflow está fora do ar", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("rede"));
    deliverSoon(organizationId);
    await afterResponse[0]!();
    expect(settle).toHaveBeenCalledExactlyOnceWith(message, expect.objectContaining({ status: "RETRY" }));
  });

  it("não derruba o processo quando o ambiente está errado", async () => {
    deliverSoon(organizationId);
    vi.spyOn(env, "getEnv").mockImplementationOnce(() => {
      throw new Error("ambiente");
    });
    await expect(afterResponse[0]!()).resolves.toBeUndefined();
  });
});

describe("rotina agendada", () => {
  const withSecret = (value: string | undefined) =>
    vi.spyOn(env, "getEnv").mockReturnValue({ ...env.readEnv(validEnv), CRON_SECRET: value });

  it("entrega o que está na fila de todas as organizações", async () => {
    withSecret(CRON_SECRET);
    const response = await call(`Bearer ${CRON_SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 1 });
    expect(settle).toHaveBeenCalledExactlyOnceWith(message, { status: "DONE" });
  });

  it.each([
    ["sem credencial", CRON_SECRET, undefined],
    ["com o segredo errado", CRON_SECRET, "Bearer outro"],
    ["sem segredo configurado", undefined, "Bearer undefined"],
  ])("recusa a chamada %s", async (_label, configured, authorization) => {
    withSecret(configured);
    expect((await call(authorization)).status).toBe(401);
    expect(claimDue).not.toHaveBeenCalled();
  });

  it("responde 500 quando o banco falha, para o agendador registrar", async () => {
    withSecret(CRON_SECRET);
    vi.mocked(listOrganizationsWithWork).mockRejectedValue(new Error("banco"));
    expect((await call(`Bearer ${CRON_SECRET}`)).status).toBe(500);
  });
});
