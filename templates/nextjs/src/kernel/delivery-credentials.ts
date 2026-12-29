import type { Principal } from "./access";
import { type TenantTransaction, withTenant } from "./db";
import { getEnv } from "./env";
import { createOrgSecrets } from "./org-secrets";

const purposeOf = (userId: string): string => `delivery:${userId}`;

/**
 * Empresta ao worker o JWT de 15 minutos da pessoa. O Adaflow tira o autor do evento da credencial, então a
 * auditoria só pode sair com a dela. Vencido, o evento espera a próxima visita da mesma pessoa.
 */
export async function lendCredential(
  principal: Principal,
  credential: { token: string; expiresAt: Date },
): Promise<void> {
  const { organizationId, userId } = principal;
  const secrets = createOrgSecrets(getEnv().DATA_ENCRYPTION_KEY);
  const sealedToken = secrets.seal(organizationId, purposeOf(userId), credential.token);
  const data = { sealedToken, expiresAt: credential.expiresAt };
  await withTenant(organizationId, (tx) =>
    tx.deliveryCredential.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, ...data },
      update: data,
    }),
  );
}

export async function readCredential(organizationId: string, userId: string): Promise<string | null> {
  const row = await withTenant(organizationId, (tx) =>
    tx.deliveryCredential.findFirst({ where: { userId, expiresAt: { gt: new Date() } } }),
  );
  if (!row) return null;
  return createOrgSecrets(getEnv().DATA_ENCRYPTION_KEY).open(organizationId, purposeOf(userId), row.sealedToken);
}

export async function dropCredential(tx: TenantTransaction, userId: string): Promise<void> {
  await tx.deliveryCredential.deleteMany({ where: { userId } });
}

export async function dropExpiredCredentials(organizationId: string): Promise<void> {
  await withTenant(organizationId, (tx) =>
    tx.deliveryCredential.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
  );
}
