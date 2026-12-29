import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getEnv } from "@/kernel/env";
import { AppError, errorFields } from "@/kernel/errors";
import { logger } from "@/kernel/logger";
import { type Access, releaseAudit, requireAccess } from "./access";

/**
 * Acesso para página. `null` quer dizer que o Adaflow não respondeu: a página mostra o aviso e mantém a sessão,
 * em vez de mandar a pessoa entrar de novo.
 */
export async function requirePageAccess(returnTo: string): Promise<Access | null> {
  const cookie = (await headers()).get("cookie") ?? "";
  try {
    const access = await requireAccess(new Request(getEnv().APP_URL, { headers: { cookie } }));
    await releaseAudit(access);
    return access;
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    logger().info({ page: returnTo, ...errorFields(error) }, "page.access_refused");
    if (error.code === "SESSION_UNAVAILABLE") return null;
    if (error.code === "UNAUTHENTICATED") redirect(`/entrar?returnTo=${encodeURIComponent(returnTo)}`);
    redirect(`/sem-acesso?motivo=${error.code}`);
  }
}
