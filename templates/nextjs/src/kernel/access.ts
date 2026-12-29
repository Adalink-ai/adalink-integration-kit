import { AppError } from "./errors";

export const ROLES = ["ADMIN", "EDITOR", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];

export type Permission = "note.read" | "note.write";

const GRANTS: Record<Role, readonly Permission[]> = {
  ADMIN: ["note.read", "note.write"],
  EDITOR: ["note.read", "note.write"],
  VIEWER: ["note.read"],
};

/** Quem está agindo, já conferido no banco deste app. */
export interface Principal {
  memberId: string;
  userId: string;
  organizationId: string;
  role: Role;
}

export function can(principal: Principal, permission: Permission): boolean {
  return GRANTS[principal.role].includes(permission);
}

/** Primeira linha de todo caso de uso, antes de qualquer efeito. */
export function authorize(principal: Principal, permission: Permission): void {
  if (!can(principal, permission)) {
    throw new AppError("FORBIDDEN", `Expected permission ${permission}, got role ${principal.role}`);
  }
}
