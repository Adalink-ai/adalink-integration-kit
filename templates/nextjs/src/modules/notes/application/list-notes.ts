import { authorize, type Principal } from "@/kernel/access";
import type { Note } from "../domain/note";
import type { NotesUnitOfWork } from "./ports";

const RECENT_LIMIT = 50;

export async function listNotes(unitOfWork: NotesUnitOfWork, principal: Principal): Promise<Note[]> {
  authorize(principal, "note.read");
  return unitOfWork(principal, ({ notes }) => notes.listRecent(RECENT_LIMIT));
}
