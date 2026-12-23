import { withTenant } from "@/kernel/db";
import { dropCredential } from "@/kernel/delivery-credentials";
import { newId } from "@/kernel/ids";
import type { InOrganization } from "../application/ports";

export const inOrganization: InOrganization = (organizationId, work) =>
  withTenant(organizationId, (tx) =>
    work({
      findOrganization: () => tx.organization.findUnique({ where: { id: organizationId } }),
      findMember: (userId) => tx.member.findUnique({ where: { organizationId_userId: { organizationId, userId } } }),
      hasAdmin: async () => (await tx.member.count({ where: { role: "ADMIN", status: "ACTIVE" } })) > 0,
      async addMember({ identity, role }) {
        const { userId, name, email } = identity;
        await tx.member.createMany({
          data: [{ id: newId(), organizationId, userId, name, email, role }],
          skipDuplicates: true,
        });
      },
      async revokeMember({ member, userId, occurredAt }) {
        await tx.member.update({
          where: { id: member.id },
          data: { status: "REMOVED", statusChangedAt: occurredAt },
        });
        await dropCredential(tx, userId);
        await tx.auditLog.create({
          data: {
            id: newId(),
            organizationId,
            action: "app.acesso.encerrado",
            resource: "Pessoa",
            subjectId: member.id,
            metadata: { source: "adaflow.webhook" },
            occurredAt,
          },
        });
      },
      async registerEvent({ id, type }) {
        const { count } = await tx.webhookEvent.createMany({
          data: [{ organizationId, id, type }],
          skipDuplicates: true,
        });
        return count === 1;
      },
    }),
  );
