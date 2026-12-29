import { assertDatabaseReady } from "@/kernel/db";
import { errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";

export const dynamic = "force-dynamic";

/** Pronto para receber tráfego: o banco responde e o usuário dele está sujeito à RLS. */
export async function GET(): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  try {
    await assertDatabaseReady();
    return Response.json({ status: "ready" }, { headers });
  } catch (error) {
    logger().error(errorFields(error), "health.not_ready");
    return Response.json({ status: "not_ready" }, { status: 503, headers });
  }
}
