import { ZodError } from "zod";
import { getEnv } from "@/kernel/env";
import { AppError, errorFields } from "@/kernel/errors";
import { newId } from "@/kernel/ids";
import { logger } from "@/kernel/logger";
import { type Access, releaseAudit, requireAccess } from "./access";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type Handler = (request: Request) => Promise<Response>;

/** Corpo de erro único do app. `supportId` liga a tela à linha do log. */
export function errorResponse(error: AppError, supportId: string): Response {
  return Response.json(
    { code: error.code, message: error.userMessage, supportId },
    { status: error.status, headers: { "cache-control": "no-store" } },
  );
}

/**
 * O cookie autentica sozinho, e SameSite=Lax não separa apps irmãos em *.adalink.app: sem esta conferência, a
 * página de outro app escreveria em nome da pessoa.
 */
export function assertSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  if (origin !== getEnv().APP_ORIGIN) {
    throw new AppError("ORIGIN_REJECTED", `Expected origin ${getEnv().APP_ORIGIN}, got ${origin ?? "none"}`);
  }
}

function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    const fields = error.issues.map((issue) => issue.path.join(".") || "body").join(", ");
    return new AppError("INVALID_INPUT", `Expected valid input, got invalid ${fields}`);
  }
  return new AppError("INTERNAL", "Expected the route to finish, got an unexpected error", { cause: error });
}

/** Rota sem sessão. Confere a origem em toda escrita, registra o pedido e devolve erro no formato do app. */
export function publicRoute(name: string, handler: Handler): Handler {
  return async (request) => {
    const requestId = newId();
    const startedAt = performance.now();
    const log = (status: number) => ({
      requestId,
      route: name,
      method: request.method,
      status,
      ms: Math.round(performance.now() - startedAt),
    });
    try {
      if (!READ_METHODS.has(request.method)) assertSameOrigin(request);
      const response = await handler(request);
      logger().info(log(response.status), "http.request");
      return response;
    } catch (error) {
      const appError = toAppError(error);
      const fields = { ...log(appError.status), ...errorFields(appError.cause ?? appError), errorCode: appError.code };
      if (appError.status >= 500) logger().error(fields, "http.request_failed");
      else logger().info(fields, "http.request_refused");
      return errorResponse(appError, requestId);
    }
  };
}

/** Rota de quem está logado e tem acesso ativo. Depois de uma escrita, libera a auditoria que ela gerou. */
export function protectedRoute(
  name: string,
  handler: (request: Request, access: Access) => Promise<Response>,
): Handler {
  return publicRoute(name, async (request) => {
    const access = await requireAccess(request);
    const response = await handler(request, access);
    if (!READ_METHODS.has(request.method)) await releaseAudit(access);
    return response;
  });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch (error) {
    throw new AppError("INVALID_INPUT", "Expected a JSON body, got unreadable content", { cause: error });
  }
}
