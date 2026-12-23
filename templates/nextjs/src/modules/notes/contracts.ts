import { z } from "zod";
import { NOTE_MAX_LENGTH } from "./domain/note";

/** Usado pela rota e pela tela. */
export const addNoteInput = z.object({ text: z.string().trim().min(1).max(NOTE_MAX_LENGTH) });
