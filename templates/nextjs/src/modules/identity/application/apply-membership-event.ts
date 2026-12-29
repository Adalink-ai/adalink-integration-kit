import { shouldRevoke } from "../domain/membership";
import type { InOrganization, MembershipEvent } from "./ports";

export type EventOutcome = "repeated" | "revoked" | "ignored";

/** Recebe o evento com a assinatura já conferida. O registro do id e o efeito ficam na mesma transação. */
export async function applyMembershipEvent(
  inOrganization: InOrganization,
  event: MembershipEvent,
): Promise<EventOutcome> {
  return inOrganization(event.organizationId, async (store) => {
    if (!(await store.registerEvent({ id: event.id, type: event.type }))) return "repeated";
    // Troca de papel no Adaflow não muda nada aqui: o papel deste app é local.
    if (event.type !== "organization.member.removed") return "ignored";
    const { userId, occurredAt } = event;
    const member = await store.findMember(userId);
    if (!member || !shouldRevoke(member, occurredAt)) return "ignored";
    await store.revokeMember({ member, userId, occurredAt });
    return "revoked";
  });
}
