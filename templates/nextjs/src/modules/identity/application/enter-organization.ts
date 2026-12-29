import type { Principal } from "@/kernel/access";
import { AppError } from "@/kernel/errors";
import { initialRole } from "../domain/membership";
import type { InOrganization, VerifiedIdentity } from "./ports";

/**
 * Roda a cada pedido. É esta consulta que encerra a sessão local: o cookie é selado e não tem lista de sessões,
 * então quem sai da organização perde o acesso porque o vínculo deixa de estar ativo, sem esperar o cookie vencer.
 */
export async function enterOrganization(
  inOrganization: InOrganization,
  identity: VerifiedIdentity,
): Promise<Principal> {
  return inOrganization(identity.organizationId, async (store) => {
    const organization = await store.findOrganization();
    if (organization?.status !== "ACTIVE") {
      const got = organization?.status ?? "none";
      throw new AppError(
        "ORGANIZATION_NOT_ENABLED",
        `Expected active organization ${identity.organizationId}, got ${got}`,
      );
    }
    let member = await store.findMember(identity.userId);
    if (!member) {
      const role = initialRole(organization, identity.email, await store.hasAdmin());
      await store.addMember({ identity, role });
      member = await store.findMember(identity.userId);
    }
    if (member?.status !== "ACTIVE") {
      throw new AppError("ACCESS_REVOKED", `Expected active member, got ${member?.status ?? "none"}`);
    }
    const { userId, organizationId } = identity;
    return { memberId: member.id, userId, organizationId, role: member.role };
  });
}
