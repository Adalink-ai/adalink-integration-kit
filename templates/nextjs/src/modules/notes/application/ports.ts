import type { Principal } from "@/kernel/access";
import type { AuditTrail } from "@/kernel/audit";
import type { Note } from "../domain/note";

export interface NoteStore {
  add(note: Note): Promise<void>;
  listRecent(limit: number): Promise<Note[]>;
}

/** Executa tudo numa transação da organização do principal. */
export type NotesUnitOfWork = <T>(
  principal: Principal,
  work: (scope: { notes: NoteStore; audit: AuditTrail }) => Promise<T>,
) => Promise<T>;
