import { newId } from "@/kernel/ids";
import { addNote } from "@/modules/notes/application/add-note";
import { addNoteInput } from "@/modules/notes/contracts";
import { notesUnitOfWork } from "@/modules/notes/infrastructure/notes-unit-of-work";
import { protectedRoute, readJson } from "@/server/route";

export const POST = protectedRoute("notes.add", async (request, { principal }) => {
  const input = addNoteInput.parse(await readJson(request));
  const deps = { unitOfWork: notesUnitOfWork, newId, now: () => new Date() };
  const { id } = await addNote(deps, principal, input);
  return Response.json({ id }, { status: 201 });
});
