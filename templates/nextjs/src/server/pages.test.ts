import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as health } from "@/app/health/route";
import { GET as ready } from "@/app/health/ready/route";
import { assertDatabaseReady } from "@/kernel/db";
import * as env from "@/kernel/env";
import { AppError, type ErrorCode } from "@/kernel/errors";
import { proxy } from "@/proxy";
import { principalOf } from "../../tests/support/principal";
import { type Access, releaseAudit, requireAccess } from "./access";
import { checkEnvironment } from "./boot";
import { requirePageAccess } from "./page-access";

vi.mock("@/kernel/db");
vi.mock("./access");
vi.mock("next/headers", () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`redirect:${url}`);
  },
}));

beforeEach(() => vi.resetAllMocks());

describe("acesso de página", () => {
  const refuseWith = (code: ErrorCode) => vi.mocked(requireAccess).mockRejectedValue(new AppError(code, "teste"));

  it("devolve o acesso e libera a auditoria pendente", async () => {
    const session = { token: "", expiresAt: new Date(), identity: {}, raw: {} } as unknown as Access["session"];
    const access: Access = { principal: principalOf("VIEWER"), session };
    vi.mocked(requireAccess).mockResolvedValue(access);
    expect(await requirePageAccess("/")).toBe(access);
    expect(releaseAudit).toHaveBeenCalledWith(access);
  });

  it("não manda entrar de novo quando o Adaflow está fora do ar", async () => {
    refuseWith("SESSION_UNAVAILABLE");
    expect(await requirePageAccess("/")).toBeNull();
  });

  it("leva para o login guardando o destino, e para a tela de sem acesso com o motivo", async () => {
    refuseWith("UNAUTHENTICATED");
    await expect(requirePageAccess("/notas?a=1")).rejects.toThrow("redirect:/entrar?returnTo=%2Fnotas%3Fa%3D1");
    refuseWith("ACCESS_REVOKED");
    await expect(requirePageAccess("/")).rejects.toThrow("redirect:/sem-acesso?motivo=ACCESS_REVOKED");
  });

  it("repassa erro inesperado para a tela de erro", async () => {
    vi.mocked(requireAccess).mockRejectedValue(new TypeError("banco"));
    await expect(requirePageAccess("/")).rejects.toThrow(TypeError);
  });
});

describe("subida", () => {
  it("para o processo com a lista do que falta no ambiente", () => {
    const exit = vi.spyOn(process, "exit").mockReturnValue(undefined as never);
    const output = vi.spyOn(console, "error").mockReturnValue();
    const getEnv = vi.spyOn(env, "getEnv");
    checkEnvironment();
    expect(exit).not.toHaveBeenCalled();
    getEnv.mockImplementation(() => env.readEnv({}));
    checkEnvironment();
    expect(exit).toHaveBeenCalledWith(1);
    expect(output).toHaveBeenCalledWith(expect.stringContaining("DATABASE_URL"));
    getEnv.mockImplementation(() => {
      throw new TypeError("outro erro");
    });
    expect(checkEnvironment).toThrow(TypeError);
  });
});

describe("saúde", () => {
  it("responde vivo sem consultar o banco", () => {
    expect(health().status).toBe(200);
    expect(assertDatabaseReady).not.toHaveBeenCalled();
  });

  it("só fica pronto com o banco no ar", async () => {
    expect((await ready()).status).toBe(200);
    vi.mocked(assertDatabaseReady).mockRejectedValue(new Error("banco"));
    expect((await ready()).status).toBe(503);
  });
});

describe("política de conteúdo", () => {
  const policyOf = () => proxy(new NextRequest("https://app.test/")).headers.get("content-security-policy") ?? "";

  it("usa um nonce novo por resposta e não libera script solto", () => {
    expect(policyOf()).not.toBe(policyOf());
    expect(policyOf()).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/);
    expect(policyOf()).toContain("frame-ancestors 'none'");
  });

  it("libera eval só em desenvolvimento", () => {
    expect(policyOf()).not.toContain("unsafe-eval");
    vi.stubEnv("NODE_ENV", "development");
    expect(policyOf()).toContain("unsafe-eval");
    vi.unstubAllEnvs();
  });
});
