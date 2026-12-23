import type { Role } from "@/kernel/access";
import { withTenant } from "@/kernel/db";
import { getEnv } from "@/kernel/env";
import { newId } from "@/kernel/ids";
import { createOrgSecrets } from "@/kernel/org-secrets";

const WEBHOOK_PURPOSE = "webhook-secret";

export interface EnableOrganizationInput {
  organizationId: string;
  name: string;
  firstAdminEmail: string;
  /** Ausente mantém o segredo já gravado. */
  webhookSecret?: string;
}

/** Idempotente: rodar de novo atualiza os dados e não mexe em quem já entrou. */
export async function enableOrganization(input: EnableOrganizationInput): Promise<void> {
  const { organizationId, name, webhookSecret } = input;
  const data = {
    name,
    status: "ACTIVE" as const,
    firstAdminEmail: input.firstAdminEmail.toLowerCase(),
    ...(webhookSecret && {
      sealedWebhookSecret: createOrgSecrets(getEnv().DATA_ENCRYPTION_KEY).seal(
        organizationId,
        WEBHOOK_PURPOSE,
        webhookSecret,
      ),
    }),
  };
  await withTenant(organizationId, (tx) =>
    tx.organization.upsert({ where: { id: organizationId }, create: { id: organizationId, ...data }, update: data }),
  );
}

/** Define o papel e devolve o acesso a quem tinha saído. `false` quando a pessoa ainda não entrou no app. */
export async function setMemberRole(organizationId: string, email: string, role: Role): Promise<boolean> {
  return withTenant(organizationId, async (tx) => {
    const member = await tx.member.findFirst({ where: { email: email.toLowerCase() } });
    if (!member) return false;
    const now = new Date();
    const reactivation = member.status === "REMOVED" ? { status: "ACTIVE" as const, statusChangedAt: now } : {};
    await tx.member.update({ where: { id: member.id }, data: { role, ...reactivation } });
    await tx.auditLog.create({
      data: {
        id: newId(),
        organizationId,
        action: "app.papel.alterado",
        resource: "Pessoa",
        subjectId: member.id,
        metadata: { from: member.role, to: role, reactivated: member.status === "REMOVED", source: "cli" },
        occurredAt: now,
      },
    });
    return true;
  });
}

export async function readWebhookSecret(organizationId: string): Promise<string | null> {
  const row = await withTenant(organizationId, (tx) =>
    tx.organization.findUnique({ where: { id: organizationId }, select: { sealedWebhookSecret: true } }),
  );
  if (!row?.sealedWebhookSecret) return null;
  const secrets = createOrgSecrets(getEnv().DATA_ENCRYPTION_KEY);
  return secrets.open(organizationId, WEBHOOK_PURPOSE, row.sealedWebhookSecret);
}
