export const dynamic = "force-dynamic";

/** O processo responde. Não consulta nada: banco fora do ar não deve reiniciar o app. */
export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "cache-control": "no-store" } });
}
