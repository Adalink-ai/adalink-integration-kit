import { AppError } from "@/kernel/errors";

export const NOTE_MAX_LENGTH = 280;

export interface Note {
  id: string;
  text: string;
  createdAt: Date;
}

export function createNote(input: { id: string; text: string; now: Date }): Note {
  const text = input.text.trim();
  if (text.length === 0 || text.length > NOTE_MAX_LENGTH) {
    throw new AppError("INVALID_INPUT", `Expected 1 to ${NOTE_MAX_LENGTH} characters, got ${text.length}`);
  }
  return { id: input.id, text, createdAt: input.now };
}
