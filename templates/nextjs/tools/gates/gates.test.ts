import { describe, expect, it } from "vitest";
import { findLooseDependencies, findUnpinnedSupply } from "./dependencies.mjs";
import { findLongFiles, MAX_LINES } from "./file-size.mjs";
import { findSecrets } from "./secrets.mjs";
import { findMisplacedSql } from "./sql.mjs";

// Montado em partes: o próprio gate leria um valor inteiro como segredo de verdade.
const fake = (prefix: string, length: number) => prefix + "a1B2".repeat(length / 4);

describe("gate de segredo", () => {
  it.each([
    ["webhook", fake("whsec_", 32)],
    ["Adaflow", fake("ada_", 32)],
    ["GitHub", fake("ghp_", 36)],
    ["provedor", fake("sk-ant-", 32)],
    ["PEM", ["-----BEGIN", "PRIVATE KEY-----"].join(" ")],
    ["banco remoto", ["postgresql://app", "s3nha@db.empresa.com/app"].join(":")],
  ])("barra %s e não repete o valor na saída", (_label, value) => {
    const problems = findSecrets({ path: "src/a.ts", content: `const x = 1;\nconst y = "${value}";` });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("src/a.ts:2");
    expect(problems[0]).not.toContain(value);
  });

  it("barra arquivo .env e aceita .env.example com banco local", () => {
    const content = "DATABASE_URL=postgresql://app_runtime:app_runtime@localhost:5432/app";
    expect(findSecrets({ path: ".env", content })).toHaveLength(1);
    expect(findSecrets({ path: "config/.env.production", content })).toHaveLength(1);
    expect(findSecrets({ path: ".env.example", content })).toEqual([]);
  });
});

describe("gate de dependência", () => {
  it.each(["^1.2.3", "~1.2.3", "latest", "1.x", "https://exemplo.com/pacote.tgz"])("barra a versão %s", (version) => {
    expect(findLooseDependencies({ dependencies: { zod: version } }, { zod: "validação" })).toHaveLength(1);
  });

  it("aceita versão exata com motivo", () => {
    const manifest = { dependencies: { zod: "4.6.7" }, devDependencies: { next: "16.0.0-beta.1" } };
    expect(findLooseDependencies(manifest, { zod: "validação", next: "web" })).toEqual([]);
  });

  it("barra dependência sem motivo e motivo que sobrou", () => {
    const problems = findLooseDependencies({ dependencies: { zod: "4.6.7" } }, { pino: "log" });
    expect(problems).toEqual([expect.stringContaining("falta o motivo de zod"), expect.stringContaining("pino")]);
  });

  it("barra action por tag e imagem sem digest", () => {
    const content = ["- uses: actions/checkout@v7", "  image: postgres:16", "- uses: ./local"].join("\n");
    expect(findUnpinnedSupply({ path: ".github/workflows/ci.yml", content })).toHaveLength(2);
  });

  it("aceita action por SHA e imagem com digest, e ignora outros arquivos", () => {
    const content = [`- uses: a/b@${"0".repeat(40)} # v1`, `image: pg@sha256:${"0".repeat(64)}`].join("\n");
    expect(findUnpinnedSupply({ path: "compose.yaml", content })).toEqual([]);
    expect(findUnpinnedSupply({ path: "README.md", content: "- uses: a/b@v1" })).toEqual([]);
  });
});

describe("gate de SQL", () => {
  it("barra SQL montado por texto em qualquer lugar", () => {
    const content = "await tx.$queryRawUnsafe(sql);";
    expect(findMisplacedSql({ path: "src/kernel/db.ts", content })).toHaveLength(1);
  });

  it("barra SQL parametrizado fora do kernel e da infraestrutura", () => {
    const content = "await tx.$queryRaw`SELECT 1`;";
    expect(findMisplacedSql({ path: "src/app/page.tsx", content })).toHaveLength(1);
    expect(findMisplacedSql({ path: "src/modules/notes/application/a.ts", content })).toHaveLength(1);
    expect(findMisplacedSql({ path: "src/modules/notes/infrastructure/a.ts", content })).toEqual([]);
    expect(findMisplacedSql({ path: "src/kernel/db.ts", content })).toEqual([]);
    expect(findMisplacedSql({ path: "tests/integration/a.test.ts", content })).toEqual([]);
  });
});

describe("gate de tamanho", () => {
  it("aceita o limite e barra uma linha a mais", () => {
    const lines = (count: number) => "x\n".repeat(count);
    expect(findLongFiles({ path: "src/a.ts", content: lines(MAX_LINES) })).toEqual([]);
    expect(findLongFiles({ path: "src/a.ts", content: lines(MAX_LINES + 1) })).toHaveLength(1);
    expect(findLongFiles({ path: "docs/a.md", content: lines(MAX_LINES + 1) })).toEqual([]);
  });
});
