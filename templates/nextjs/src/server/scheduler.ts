import { createHash, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/kernel/env";

const digest = (value: string): Buffer => createHash("sha256").update(value).digest();

/** Só o agendador da hospedagem conhece o CRON_SECRET. Sem o segredo configurado, ninguém passa. */
export function isScheduler(request: Request): boolean {
  const { CRON_SECRET } = getEnv();
  if (!CRON_SECRET) return false;
  // O resumo iguala os tamanhos, que timingSafeEqual exige.
  return timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${CRON_SECRET}`));
}
