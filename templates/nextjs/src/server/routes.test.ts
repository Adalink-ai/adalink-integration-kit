import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as login, POST as authPost } from "@/app/api/adaflow-auth/[...path]/route";
import { POST as addNote } from "@/app/api/notes/route";
import { POST as enterSession } from "@/app/api/session/route";
import { POST as webhook } from "@/app/hooks/adaflow/[organizationId]/route";
import { lendCredential } from "@/kernel/delivery-credentials";
import { newId } from "@/kernel/ids";
import type { MembershipStore } from "@/modules/identity/application/ports";
import { inOrganization } from "@/modules/identity/infrastructure/membership-store";
import { readWebhookSecret } from "@/modules/identity/infrastructure/organization-settings";
import { notesUnitOfWork } from "@/modules/notes/infrastructure/notes-unit-of-work";
import { adaflowJwt, exchangeCode, signIn, stubAdaflow, webhookOf } from "../../tests/support/adaflow";
import { validEnv } from "../../tests/support/env";
import { deliverSoon } from "./deliver-soon";

vi.mock("@/kernel/delivery-credentials");
vi.mock("@/modules/identity/infrastructure/membership-store");
vi.mock("@/modules/identity/infrastructure/organization-settings");
vi.mock("@/modules/notes/infrastructure/notes-unit-of-work");
vi.mock("./deliver-soon");

const store = {
  findOrganization: vi.fn<MembershipStore["findOrganization"]>(),
  findMember: vi.fn<MembershipStore["findMember"]>(),
  hasAdmin: vi.fn<MembershipStore["hasAdmin"]>(),
  addMember: vi.fn<MembershipStore["addMember"]>(),
  revokeMember: vi.fn<MembershipStore["revokeMember"]>(),
  registerEvent: vi.fn<MembershipStore["registerEvent"]>(),
};
const member = { id: newId(), role: "EDITOR", status: "ACTIVE", statusChangedAt: new Date(0) } as const;
const addToStore = vi.fn(() => Promise.resolve());

const post = (path: string, options: { cookie?: string; body?: unknown; origin?: string | null } = {}): Request => {
  const { cookie = "", body = {}, origin = validEnv.APP_URL } = options;
  const headers = { "content-type": "application/json", cookie, ...(origin && { origin }) };
  return new Request(`${validEnv.APP_URL}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
};
const signInAs = (jwt: string, routes?: Parameters<typeof stubAdaflow>[1]) => {
  stubAdaflow(jwt, routes);
  return signIn({ GET: login, POST: authPost });
};

beforeEach(() => {
  store.findOrganization.mockResolvedValue({ status: "ACTIVE", firstAdminEmail: null });
  store.findMember.mockResolvedValue(member);
  store.registerEvent.mockResolvedValue(true);
  vi.mocked(inOrganization).mockImplementation((_organizationId, work) => work(store));
  vi.mocked(notesUnitOfWork).mockImplementation((_principal, work) =>
    work({
      notes: { add: addToStore, listRecent: () => Promise.resolve([]) },
      audit: { record: () => Promise.resolve() },
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("login", () => {
  it("guarda a sessão em cookie que a página não lê e não devolve token nenhum", async () => {
    stubAdaflow(adaflowJwt());
    const response = await login(new Request(`${validEnv.APP_URL}/api/adaflow-auth/login`));
    expect(response.status).toBe(302);
    expect(new URL(response.headers.get("location") ?? "").origin).toBe(validEnv.ADAFLOW_URL);
    expect(await signIn({ GET: login, POST: authPost })).toMatch(/^__Host-app_session=/);
  });

  it("não expõe a rota que devolveria o JWT", async () => {
    const cookie = await signInAs(adaflowJwt());
    const url = `${validEnv.APP_URL}/api/adaflow-auth/v1/auth/token`;
    expect((await login(new Request(url, { headers: { cookie } }))).status).toBe(404);
  });

  it("responde 503 quando o Adaflow cai no meio da troca do código", async () => {
    const down = { "/v1/auth/partner/handoff/exchange": () => Promise.reject(new TypeError("rede")) };
    stubAdaflow(adaflowJwt(), down);
    const response = await exchangeCode({ GET: login, POST: authPost });
    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("registra a entrada na Governança e libera a auditoria pendente da pessoa", async () => {
    const jwt = adaflowJwt();
    const cookie = await signInAs(jwt);
    expect((await enterSession(post("/api/session", { cookie }))).status).toBe(204);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/v1/audit/events/batch"), expect.anything());
    expect(lendCredential).toHaveBeenCalledWith(
      expect.objectContaining({ role: "EDITOR" }),
      expect.objectContaining({ token: jwt }),
    );
  });

  it("registra a recusa e entra mesmo quando a Governança falha", async () => {
    store.findMember.mockResolvedValue({ ...member, status: "REMOVED" });
    const cookie = await signInAs(adaflowJwt(), {
      "/v1/audit/events/batch": () => new Response(null, { status: 400 }),
    });
    const refused = await enterSession(post("/api/session", { cookie }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "ACCESS_REVOKED" });
    store.findMember.mockResolvedValue(member);
    expect((await enterSession(post("/api/session", { cookie }))).status).toBe(204);
  });
});

describe("rota protegida", () => {
  const write = (cookie: string, body: unknown = { text: "Oi" }) => addNote(post("/api/notes", { cookie, body }));

  it("grava, libera a auditoria da escrita e a entrega em seguida", async () => {
    const response = await write(await signInAs(adaflowJwt()));
    expect(response.status).toBe(201);
    expect(addToStore).toHaveBeenCalledOnce();
    expect(lendCredential).toHaveBeenCalledOnce();
    const [principal] = vi.mocked(lendCredential).mock.calls[0]!;
    expect(deliverSoon).toHaveBeenCalledExactlyOnceWith(principal.organizationId);
  });

  it("não perde a escrita quando a liberação da auditoria falha", async () => {
    vi.mocked(lendCredential).mockRejectedValueOnce(new Error("banco"));
    expect((await write(await signInAs(adaflowJwt()))).status).toBe(201);
    expect(deliverSoon).not.toHaveBeenCalled();
  });

  it.each([null, "https://outro.adalink.app"])("recusa a escrita com origem %s", async (origin) => {
    const cookie = await signInAs(adaflowJwt());
    const response = await addNote(post("/api/notes", { cookie, origin, body: { text: "Oi" } }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "ORIGIN_REJECTED" });
    expect(addToStore).not.toHaveBeenCalled();
  });

  it("responde 401 sem sessão", async () => {
    stubAdaflow(adaflowJwt());
    expect((await write("")).status).toBe(401);
  });

  it.each([
    ["renovação da sessão", { "/v1/auth/token": () => new Response(null, { status: 502 }) }],
    ["rede", { "/v1/auth/token": () => Promise.reject(new TypeError("rede")) }],
  ])("responde 503 e mantém o cookie quando falha: %s", async (_label, routes) => {
    const response = await write(await signInAs(adaflowJwt(), routes));
    expect(response.status).toBe(503);
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["emitido para outro app", { azp: "https://outro.adalink.app" }, 401, "UNAUTHENTICATED"],
    ["de outro emissor", { iss: "https://falso.test" }, 401, "UNAUTHENTICATED"],
    ["sem e-mail", { email: undefined }, 401, "UNAUTHENTICATED"],
    ["sem organização", { organizationId: undefined }, 403, "ORGANIZATION_REQUIRED"],
  ])("recusa token %s", async (_label, claims, status, code) => {
    const response = await write(await signInAs(adaflowJwt(claims)));
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });

  it("recusa quem só lê, sem chegar ao banco", async () => {
    store.findMember.mockResolvedValue({ ...member, role: "VIEWER" });
    expect((await write(await signInAs(adaflowJwt()))).status).toBe(403);
    expect(addToStore).not.toHaveBeenCalled();
  });

  it("responde 400 para corpo inválido e 500 sem detalhe para erro inesperado", async () => {
    const cookie = await signInAs(adaflowJwt());
    expect((await write(cookie, { text: " " })).status).toBe(400);
    expect((await write(cookie, [])).status).toBe(400);
    const unreadable = new Request(post("/api/notes", { cookie }), { body: "{" });
    expect((await addNote(unreadable)).status).toBe(400);

    addToStore.mockRejectedValueOnce(new Error("senha do banco no texto do erro"));
    const failed = await write(cookie);
    expect(failed.status).toBe(500);
    expect(await failed.text()).not.toContain("senha");
  });
});

describe("webhook da organização", () => {
  const SECRET = "segredo-de-webhook-de-teste";
  const organizationId = newId();
  const removal = (data: Record<string, unknown> = {}) => ({
    id: newId(),
    type: "organization.member.removed",
    occurredAt: new Date().toISOString(),
    data: { organizationId, userId: newId(), ...data },
  });
  const deliver = (event: Record<string, unknown>, options: { to?: string; secret?: string } = {}) => {
    const { body, signature } = webhookOf(event, options.secret ?? SECRET);
    const to = options.to ?? organizationId;
    const headers = { "x-adalink-signature": signature };
    return webhook(new Request(`${validEnv.APP_URL}/hooks/adaflow/${to}`, { method: "POST", headers, body }), {
      params: Promise.resolve({ organizationId: to }),
    });
  };

  beforeEach(() => {
    vi.mocked(readWebhookSecret).mockResolvedValue(SECRET);
  });

  it("encerra o acesso de quem saiu", async () => {
    expect((await deliver(removal())).status).toBe(204);
    expect(store.revokeMember).toHaveBeenCalledOnce();
  });

  it("recusa assinatura errada, organização sem segredo e endereço inválido com a mesma resposta", async () => {
    expect((await deliver(removal(), { secret: "outro-segredo" })).status).toBe(401);
    expect((await deliver(removal(), { to: "nao-e-uuid" })).status).toBe(401);
    vi.mocked(readWebhookSecret).mockResolvedValue(null);
    expect((await deliver(removal())).status).toBe(401);
    expect(store.registerEvent).not.toHaveBeenCalled();
  });

  it("recusa evento assinado que fala de outra organização", async () => {
    expect((await deliver(removal({ organizationId: newId() }))).status).toBe(400);
    expect(store.revokeMember).not.toHaveBeenCalled();
  });

  it("responde 500 quando não conseguiu gravar, para o Adaflow entregar de novo", async () => {
    store.registerEvent.mockRejectedValue(new Error("banco"));
    expect((await deliver(removal())).status).toBe(500);
  });
});
