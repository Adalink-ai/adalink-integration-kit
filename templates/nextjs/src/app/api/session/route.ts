import { enterApp, releaseAudit } from "@/server/access";
import { publicRoute } from "@/server/route";

/** Última etapa do login, chamada pela página de callback depois da troca do código. */
export const POST = publicRoute("session.enter", async (request) => {
  await releaseAudit(await enterApp(request));
  return new Response(null, { status: 204 });
});
