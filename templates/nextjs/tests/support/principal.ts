import type { Principal, Role } from "@/kernel/access";
import { newId } from "@/kernel/ids";

export function principalOf(role: Role, organizationId = newId()): Principal {
  return { memberId: newId(), userId: newId(), organizationId, role };
}
