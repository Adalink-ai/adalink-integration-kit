import { AppError } from "@/kernel/errors";
import { adaflowSession } from "@/modules/identity/infrastructure/adaflow-session";
import { publicRoute } from "@/server/route";

/** Login, troca do código e saída, atendidos pelo SDK. Nenhuma resposta daqui traz token. */
const handler = publicRoute("adaflow-auth", async (request) => {
  try {
    return await adaflowSession().proxy.handleOrNotFound(request);
  } catch (error) {
    throw new AppError("SESSION_UNAVAILABLE", "Expected Adaflow to answer, got a network error", { cause: error });
  }
});

export const GET = handler;
export const POST = handler;
