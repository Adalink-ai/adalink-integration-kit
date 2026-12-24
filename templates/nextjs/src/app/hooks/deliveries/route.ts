import { errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { isScheduler } from "@/server/scheduler";
import { drain, relayOnce } from "@/worker/relay";
import { relayDeps } from "@/worker/relay-deps";

const BUDGET_MS = 45_000;

/**
 * Chamada pelo agendador (vercel.json) onde não existe processo contínuo. Repete o que falhou e entrega o que
 * nasceu sem ninguém no app. A entrega comum sai antes, em `deliverSoon`.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isScheduler(request)) return new Response(null, { status: 401 });
  try {
    const deps = relayDeps();
    const claimed = await drain(() => relayOnce(deps), BUDGET_MS);
    logger().info({ claimed }, "deliveries.round_finished");
    return Response.json({ claimed }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    logger().error(errorFields(error), "deliveries.round_failed");
    return new Response(null, { status: 500 });
  }
}
