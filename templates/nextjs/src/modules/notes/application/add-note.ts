import { authorize, type Principal } from "@/kernel/access";
import { createNote, type Note } from "../domain/note";
import type { NotesUnitOfWork } from "./ports";

export interface AddNoteDeps {
  unitOfWork: NotesUnitOfWork;
  newId: () => string;
  now: () => Date;
}

export async function addNote(deps: AddNoteDeps, principal: Principal, input: { text: string }): Promise<Note> {
  authorize(principal, "note.write");
  const note = createNote({ id: deps.newId(), text: input.text, now: deps.now() });
  await deps.unitOfWork(principal, async ({ notes, audit }) => {
    await notes.add(note);
    await audit.record({ kind: "noteCreated", subjectId: note.id, occurredAt: note.createdAt });
  });
  return note;
}
