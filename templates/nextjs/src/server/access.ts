import { recordAppAccess } from "@adaflow/sdk";
import type { Principal } from "@/kernel/access";
import { lendCredential } from "@/kernel/delivery-credentials";
import { getEnv } from "@/kernel/env";
import { AppError, errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { enterOrganization } from "@/modules/identity/application/enter-organization";
import { type AuthenticatedSession, adaflowSession } from "@/modules/identity/infrastructure/adaflow-session";
import { inOrganization } from "@/modules/identity/infrastructure/membership-store";
import { deliverSoon } from "./deliver-soon";

export interface Access {
  principal: Principal;
  session: AuthenticatedSession;
}

/** Sessão válida no Adaflow e vínculo ativo no banco deste app, conferidos a cada pedido. */
export async function requireAccess(request: Request): Promise<Access> {
  const session = await adaflowSession().authenticate(request);
  return { principal: await enterOrganization(inOrganization, session.identity), session };
}

/** Fim do login: além de conferir o acesso, registra na Governança quem entrou ou foi recusado. */
export async function enterApp(request: Request): Promise<Access> {
  const session = await adaflowSession().authenticate(request);
  try {
    const principal = await enterOrganization(inOrganization, session.identity);
    await reportAccess(session);
    return { principal, session };
  } catch (error) {
    if (error instanceof AppError && error.status === 403) await reportAccess(session, error.code);
    throw error;
  }
}

async function reportAccess(session: AuthenticatedSession, deniedReason?: string): Promise<void> {
  const env = getEnv();
  const result = await recordAppAccess(
    {
      token: session.token,
      identity: session.raw,
      app: env.ADAFLOW_APP_SLUG,
      outcome: deniedReason ? "denied" : "granted",
      reason: deniedReason?.toLowerCase(),
    },
    { baseUrl: env.ADAFLOW_GATEWAY_URL, timeoutMs: 5_000 },
  );
  if (!result.ok) logger().warn(errorFields(result.error), "access.report_failed");
}

/** Libera a auditoria pendente da pessoa e a entrega em seguida. Falhar aqui só atrasa, nunca derruba o pedido. */
export async function releaseAudit({ principal, session }: Access): Promise<void> {
  try {
    await lendCredential(principal, session);
    deliverSoon(principal.organizationId);
  } catch (error) {
    logger().warn({ organizationId: principal.organizationId, ...errorFields(error) }, "audit.release_failed");
  }
}
