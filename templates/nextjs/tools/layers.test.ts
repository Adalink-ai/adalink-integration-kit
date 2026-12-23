import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const RULE = "@typescript-eslint/no-restricted-imports";
// Sem tipos: o que se testa é a regra de import, e carregar o projeto inteiro levaria minutos.
const eslint = new ESLint({
  overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
  ruleFilter: ({ ruleId }) => ruleId === RULE,
});

async function violations(filePath: string, code: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath });
  const fatal = result?.messages.filter((message) => message.fatal) ?? [];
  expect(fatal).toEqual([]);
  return result?.messages.filter((message) => message.ruleId === RULE).length ?? 0;
}

describe("limites entre camadas", () => {
  it.each([
    ["domínio importa infraestrutura", "src/modules/notes/domain/note.ts", "../infrastructure/notes-unit-of-work"],
    ["domínio importa caso de uso", "src/modules/notes/domain/note.ts", "../application/add-note"],
    ["domínio importa o banco", "src/modules/notes/domain/note.ts", "@/kernel/db"],
    ["domínio importa o SDK", "src/modules/notes/domain/note.ts", "@adaflow/sdk"],
    ["caso de uso importa infraestrutura", "src/modules/notes/application/add-note.ts", "../infrastructure/x"],
    ["módulo importa outro por apelido", "src/modules/notes/application/add-note.ts", "@/modules/identity/x"],
    ["módulo importa outro por caminho", "src/modules/notes/infrastructure/x.ts", "../../identity/domain/membership"],
    ["infraestrutura importa o client do banco", "src/modules/notes/infrastructure/x.ts", "@/generated/prisma/client"],
    ["tela importa o Astryx direto", "src/app/page.tsx", "@astryxdesign/core/Button"],
  ])("reprova quando %s", async (_label, filePath, target) => {
    expect(await violations(filePath, `import { x } from "${target}";\nexport const y = x;\n`)).toBe(1);
  });

  it("aceita o tipo de uma porta do kernel no caso de uso", async () => {
    const code = 'import type { AuditTrail } from "@/kernel/audit";\nexport type X = AuditTrail;\n';
    expect(await violations("src/modules/notes/application/ports.ts", code)).toBe(0);
  });

  it("aceita infraestrutura importando a porta e o banco", async () => {
    const code =
      'import { withTenant } from "@/kernel/db";\nimport { y } from "../application/ports";\nexport { withTenant, y };\n';
    expect(await violations("src/modules/notes/infrastructure/x.ts", code)).toBe(0);
  });
});
