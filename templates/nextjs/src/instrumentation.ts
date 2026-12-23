import type { Instrumentation } from "next";

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkEnvironment } = await import("./server/boot");
  checkEnvironment();
}

/** Erro que escapou de página ou componente. O `digest` é o código que a tela de erro mostra. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ logger }, { errorFields }] = await Promise.all([import("./kernel/logger"), import("./kernel/errors")]);
  const digest = error instanceof Error && "digest" in error ? error.digest : undefined;
  logger().error({ digest, method: request.method, route: context.routePath, ...errorFields(error) }, "page.failed");
};
