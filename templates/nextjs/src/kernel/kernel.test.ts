import { describe, expect, it } from "vitest";
import { principalOf } from "../../tests/support/principal";
import { authorize, can } from "./access";
import { AppError, errorFields, isErrorCode, userMessageOf } from "./errors";
import { isUuid, newId } from "./ids";
import { createLogger, logger } from "./logger";
import { createOrgSecrets } from "./org-secrets";

const ORG_A = newId();
const ORG_B = newId();

describe("segredo por organização", () => {
  const secrets = createOrgSecrets("chave-mestra-usada-somente-em-testes");

  it("abre o que fechou e nunca repete o texto cifrado", () => {
    const sealed = secrets.seal(ORG_A, "webhook", "valor");
    expect(secrets.open(ORG_A, "webhook", sealed)).toBe("valor");
    expect(secrets.seal(ORG_A, "webhook", "valor")).not.toBe(sealed);
    expect(sealed).not.toContain("valor");
  });

  it("não abre em outra organização, para outro uso, com outra chave ou adulterado", () => {
    const sealed = secrets.seal(ORG_A, "webhook", "valor");
    expect(() => secrets.open(ORG_B, "webhook", sealed)).toThrow();
    expect(() => secrets.open(ORG_A, "entrega", sealed)).toThrow();
    expect(() => createOrgSecrets("outra-chave").open(ORG_A, "webhook", sealed)).toThrow();
    expect(() => secrets.open(ORG_A, "webhook", `${sealed.slice(0, -4)}AAAA`)).toThrow();
    expect(() => secrets.open(ORG_A, "webhook", "v0.a.b")).toThrow(/v1/);
  });
});

describe("permissão", () => {
  it("decide pelo papel do app", () => {
    expect(can(principalOf("EDITOR"), "note.write")).toBe(true);
    expect(() => authorize(principalOf("ADMIN"), "note.write")).not.toThrow();
    expect(() => authorize(principalOf("VIEWER"), "note.write")).toThrow(AppError);
  });
});

describe("erro", () => {
  it("leva código, status e texto para a pessoa", () => {
    const error = new AppError("FORBIDDEN", "Expected a, got b");
    expect(error).toMatchObject({ status: 403, code: "FORBIDDEN", userMessage: userMessageOf("FORBIDDEN") });
    expect(isErrorCode("FORBIDDEN")).toBe(true);
    expect(isErrorCode("toString")).toBe(false);
  });

  it("não leva ao log a mensagem de erro de terceiros", () => {
    const external = Object.assign(new Error("duplicate key: ana@empresa.com"), { code: "P2002" });
    const fields = JSON.stringify(errorFields(external));
    expect(fields).toContain("P2002");
    expect(fields).not.toContain("ana@empresa.com");
    expect(errorFields(new AppError("INTERNAL", "Expected a"))).toMatchObject({ errorMessage: "Expected a" });
    expect(errorFields("texto")).toEqual({ errorName: "string" });
  });
});

describe("log", () => {
  it("remove campo sensível, inclusive aninhado", () => {
    let output = "";
    const log = createLogger("info", { write: (line) => void (output += line) });
    log.info({ email: "ana@empresa.com", request: { cookie: "sessao" }, route: "x" }, "teste");
    expect(output).not.toMatch(/ana@empresa.com|sessao/);
    expect(output).toContain('"route":"x"');
  });

  it("reaproveita o mesmo logger", () => {
    expect(logger()).toBe(logger());
  });
});

describe("id", () => {
  it("é UUID v7", () => {
    expect(isUuid(newId())).toBe(true);
    expect(newId()[14]).toBe("7");
    expect(isUuid("abc")).toBe(false);
  });
});
