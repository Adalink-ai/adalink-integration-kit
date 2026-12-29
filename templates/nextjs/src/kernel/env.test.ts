import { describe, expect, it } from "vitest";
import { validEnv } from "../../tests/support/env";
import { readEnv } from "./env";

describe("ambiente", () => {
  it("aceita o conjunto mínimo e deriva a JWKS e a origem", () => {
    const env = readEnv({ ...validEnv, ADAFLOW_JWKS_URL: "", ADAFLOW_GATEWAY_URL: "https://gateway.test/" });
    expect(env.ADAFLOW_JWKS_URL).toBe("https://gateway.test/v1/auth/jwks");
    expect(env.APP_ORIGIN).toBe("https://app.test");
  });

  it("aceita http só em localhost", () => {
    const local = { ...validEnv, APP_URL: "http://localhost:3000", ADAFLOW_SSO_REDIRECT_HOSTS: "localhost" };
    expect(readEnv(local).APP_ORIGIN).toBe("http://localhost:3000");
    expect(() => readEnv({ ...validEnv, APP_URL: "http://app.test" })).toThrow(/APP_URL: precisa ser https/);
  });

  it("diz quais variáveis faltam, todas de uma vez", () => {
    const missing = { ...validEnv, DATABASE_URL: undefined, ADAFLOW_URL: "" };
    expect(() => readEnv(missing)).toThrow(/DATABASE_URL[\s\S]*ADAFLOW_URL/);
  });

  it("não mostra o valor recusado", () => {
    const short = "curto-demais";
    expect(() => readEnv({ ...validEnv, ADAFLOW_SESSION_SECRET: short })).toThrow(/ADAFLOW_SESSION_SECRET/);
    expect(() => readEnv({ ...validEnv, ADAFLOW_SESSION_SECRET: short })).not.toThrow(new RegExp(short));
  });

  it("recusa APP_URL fora da lista de hosts de retorno", () => {
    expect(() => readEnv({ ...validEnv, ADAFLOW_SSO_REDIRECT_HOSTS: "outro.test" })).toThrow(
      /ADAFLOW_SSO_REDIRECT_HOSTS/,
    );
  });

  it("recusa a mesma chave para a sessão e para os dados", () => {
    const same = { ...validEnv, DATA_ENCRYPTION_KEY: validEnv.ADAFLOW_SESSION_SECRET };
    expect(() => readEnv(same)).toThrow(/DATA_ENCRYPTION_KEY/);
  });
});
