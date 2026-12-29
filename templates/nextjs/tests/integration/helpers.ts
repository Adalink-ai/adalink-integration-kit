import type { Principal } from "@/kernel/access";
import { newId } from "@/kernel/ids";
import { enterOrganization } from "@/modules/identity/application/enter-organization";
import { inOrganization } from "@/modules/identity/infrastructure/membership-store";
import { enableOrganization } from "@/modules/identity/infrastructure/organization-settings";
import { addNote } from "@/modules/notes/application/add-note";
import { notesUnitOfWork } from "@/modules/notes/infrastructure/notes-unit-of-work";

const ADMIN = "ana@empresa.com";

/** Organização nova por teste: ninguém depende de limpar o que o outro deixou. */
export async function newOrganization(options: { webhookSecret?: string } = {}): Promise<Principal> {
  const organizationId = newId();
  await enableOrganization({ organizationId, name: "Empresa", firstAdminEmail: ADMIN, ...options });
  return join(organizationId, ADMIN);
}

export function join(organizationId: string, email: string, userId = newId()): Promise<Principal> {
  return enterOrganization(inOrganization, { userId, organizationId, email, name: "Pessoa" });
}

export async function writeNote(principal: Principal, text = "Oi"): Promise<string> {
  const deps = { unitOfWork: notesUnitOfWork, newId, now: () => new Date() };
  return (await addNote(deps, principal, { text })).id;
}

export const inMinutes = (minutes: number): Date => new Date(Date.now() + minutes * 60_000);
