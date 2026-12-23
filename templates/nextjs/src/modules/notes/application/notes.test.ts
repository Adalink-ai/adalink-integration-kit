import { describe, expect, it } from "vitest";
import type { AuditEntry } from "@/kernel/audit";
import { newId } from "@/kernel/ids";
import { principalOf } from "../../../../tests/support/principal";
import { type Note, NOTE_MAX_LENGTH } from "../domain/note";
import { addNote } from "./add-note";
import { listNotes } from "./list-notes";
import type { NotesUnitOfWork } from "./ports";

function fakeNotes() {
  const notes = new Map<string, Note[]>();
  const audit: AuditEntry[] = [];
  const unitOfWork: NotesUnitOfWork = ({ organizationId }, work) => {
    const own = notes.get(organizationId) ?? [];
    notes.set(organizationId, own);
    return work({
      notes: {
        add: (note) => Promise.resolve(void own.unshift(note)),
        listRecent: (limit) => Promise.resolve(own.slice(0, limit)),
      },
      audit: { record: (entry) => Promise.resolve(void audit.push(entry)) },
    });
  };
  const now = new Date("2026-01-10T12:00:00Z");
  return { audit, unitOfWork, deps: { unitOfWork, newId, now: () => now } };
}

describe("notas", () => {
  it("grava a nota sem espaço sobrando e registra a trilha só com o id", async () => {
    const { deps, unitOfWork, audit } = fakeNotes();
    const editor = principalOf("EDITOR");
    const note = await addNote(deps, editor, { text: "  Ligar para o fornecedor " });
    expect(await listNotes(unitOfWork, editor)).toEqual([note]);
    expect(note.text).toBe("Ligar para o fornecedor");
    expect(audit).toEqual([{ kind: "noteCreated", subjectId: note.id, occurredAt: note.createdAt }]);
  });

  it("recusa quem só pode ler, sem gravar nada", async () => {
    const { deps, unitOfWork, audit } = fakeNotes();
    const viewer = principalOf("VIEWER");
    await expect(addNote(deps, viewer, { text: "Nota" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await listNotes(unitOfWork, viewer)).toEqual([]);
    expect(audit).toEqual([]);
  });

  it("não mostra nota de outra organização", async () => {
    const { deps, unitOfWork } = fakeNotes();
    await addNote(deps, principalOf("EDITOR"), { text: "Nota" });
    expect(await listNotes(unitOfWork, principalOf("ADMIN"))).toEqual([]);
  });

  it.each(["   ", "a".repeat(NOTE_MAX_LENGTH + 1)])("recusa texto vazio ou longo demais", async (text) => {
    const { deps } = fakeNotes();
    await expect(addNote(deps, principalOf("EDITOR"), { text })).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});
