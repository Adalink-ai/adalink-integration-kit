import type { Role } from "@/kernel/access";
import type { Member, Organization } from "../domain/membership";

/** Pessoa e organização já verificadas no JWT do Adaflow. */
export interface VerifiedIdentity {
  userId: string;
  organizationId: string;
  email: string;
  name: string;
}

/** Aviso do Adaflow sobre a pessoa na organização, com a assinatura já conferida. */
export interface MembershipEvent {
  id: string;
  type: "organization.member.removed" | "organization.member.role.changed";
  organizationId: string;
  userId: string;
  occurredAt: Date;
}

export interface MembershipStore {
  findOrganization(): Promise<Organization | null>;
  findMember(userId: string): Promise<Member | null>;
  hasAdmin(): Promise<boolean>;
  /** Não falha se a pessoa já existe: dois primeiros acessos podem chegar juntos. */
  addMember(input: { identity: VerifiedIdentity; role: Role }): Promise<void>;
  /** Encerra o acesso, apaga a credencial emprestada ao worker e grava a trilha. */
  revokeMember(input: { member: Member; userId: string; occurredAt: Date }): Promise<void>;
  /** Devolve `false` quando o evento já tinha sido recebido. */
  registerEvent(event: { id: string; type: string }): Promise<boolean>;
}

/** Executa tudo numa transação da organização. */
export type InOrganization = <T>(organizationId: string, work: (store: MembershipStore) => Promise<T>) => Promise<T>;
