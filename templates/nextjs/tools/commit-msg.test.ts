import { describe, expect, it } from "vitest";
import { commitMessageProblems } from "./commit-msg.mjs";

describe("mensagem de commit", () => {
  it.each(["feat(notas): permite criar nota", "Corrige o prazo no fuso da organização", "Merge branch 'main'"])(
    "aceita %s",
    (message) => {
      expect(commitMessageProblems(`${message}\n\n# comentário do git`)).toEqual([]);
    },
  );

  it.each([
    ["assunto curto", "ajustes"],
    ["assunto longo", "a".repeat(73)],
    ["ponto final", "Corrige o prazo da nota."],
    ["coautoria", "Corrige o prazo da nota\n\nCo-Authored-By: Alguém <a@b.c>"],
    ["rodapé de ferramenta", "Corrige o prazo da nota\n\nGenerated with Ferramenta"],
  ])("recusa %s", (_label, message) => {
    expect(commitMessageProblems(message)).toHaveLength(1);
  });
});
