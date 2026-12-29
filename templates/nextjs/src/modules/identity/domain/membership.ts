import type { Role } from "@/kernel/access";

export type MemberStatus = "ACTIVE" | "REMOVED";

export interface Organization {
  status: "ACTIVE" | "DISABLED";
  firstAdminEmail: string | null;
}

export interface Member {
  id: string;
  role: Role;
  status: MemberStatus;
  statusChangedAt: Date;
}

/**
 * Papel de quem entra pela primeira vez. O papel do Adaflow não participa: a pessoa indicada no comando
 * `org:enable` vira a primeira administradora, e todas as outras começam no papel mínimo.
 */
export function initialRole(organization: Organization, email: string, hasAdmin: boolean): Role {
  return !hasAdmin && organization.firstAdminEmail === email.toLowerCase() ? "ADMIN" : "VIEWER";
}

/** O webhook chega repetido e fora de ordem: aviso anterior à última mudança não derruba quem foi reativado. */
export function shouldRevoke(member: Member, occurredAt: Date): boolean {
  return member.status === "ACTIVE" && occurredAt >= member.statusChangedAt;
}
