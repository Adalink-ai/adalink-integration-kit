import { AdaflowWebhookError, verifyWebhook } from "@adaflow/sdk";
import { errorFields } from "@/kernel/errors";
import { isUuid } from "@/kernel/ids";
import { logger } from "@/kernel/logger";
import { applyMembershipEvent } from "@/modules/identity/application/apply-membership-event";
import { inOrganization } from "@/modules/identity/infrastructure/membership-store";
import { readWebhookSecret } from "@/modules/identity/infrastructure/organization-settings";

/**
 * Webhook da organização. A organização vai no endereço porque o segredo é de cada uma e a assinatura só pode ser
 * conferida depois de saber qual usar. Fica fora de `publicRoute`: quem chama é um servidor, sem header Origin.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ organizationId: string }> },
): Promise<Response> {
  const { organizationId } = await context.params;
  const secret = isUuid(organizationId) ? await readWebhookSecret(organizationId) : null;
  // Mesma resposta de assinatura errada: não revela quais organizações usam o app.
  if (!secret) return new Response(null, { status: 401 });
  try {
    const event = await verifyWebhook({
      rawBody: await request.text(),
      signature: request.headers.get("x-adalink-signature"),
      secret,
    });
    if (event.data.organizationId !== organizationId) return new Response(null, { status: 400 });
    const outcome = await applyMembershipEvent(inOrganization, {
      id: event.id,
      type: event.type,
      organizationId,
      userId: event.data.userId,
      occurredAt: new Date(event.occurredAt),
    });
    logger().info({ organizationId, eventId: event.id, type: event.type, outcome }, "webhook.received");
    return new Response(null, { status: 204 });
  } catch (error) {
    if (!(error instanceof AdaflowWebhookError)) {
      logger().error({ organizationId, ...errorFields(error) }, "webhook.failed");
      return new Response(null, { status: 500 });
    }
    logger().warn({ organizationId, reason: error.code }, "webhook.refused");
    return new Response(null, { status: error.status });
  }
}
