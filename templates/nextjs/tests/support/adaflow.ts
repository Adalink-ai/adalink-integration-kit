import { createHmac, generateKeyPairSync, sign } from "node:crypto";
import { vi } from "vitest";
import { newId } from "@/kernel/ids";
import { validEnv } from "./env";

const KEY_ID = "chave-de-teste";
const { publicKey, privateKey } = generateKeyPairSync("ed25519");

const encode = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");

/** JWT como o Adaflow emite para este app: EdDSA, `azp` com a origem do app e 15 minutos de validade. */
export function adaflowJwt(claims: Record<string, unknown> = {}): string {
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    iss: validEnv.ADAFLOW_JWT_ISSUER,
    azp: validEnv.APP_URL,
    sub: newId(),
    email: "ana@empresa.com",
    name: "Ana",
    organizationId: newId(),
    iat: issuedAt,
    exp: issuedAt + 15 * 60,
    ...claims,
  };
  const content = `${encode({ alg: "EdDSA", kid: KEY_ID })}.${encode(payload)}`;
  return `${content}.${sign(null, Buffer.from(content), privateKey).toString("base64url")}`;
}

/** Corpo e assinatura de um aviso da organização. */
export function webhookOf(event: Record<string, unknown>, secret: string): { body: string; signature: string } {
  const body = JSON.stringify(event);
  return { body, signature: `sha256=${createHmac("sha256", secret).update(body).digest("hex")}` };
}

type Answer = () => Response | Promise<Response>;

/** Adaflow falso no lugar do `fetch`. `routes` troca a resposta por final de caminho. */
export function stubAdaflow(jwt: string, routes: Record<string, Answer> = {}) {
  const answers: Record<string, Answer> = {
    "/v1/auth/jwks": () => Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: KEY_ID }] }),
    "/v1/auth/token": () => Response.json({ token: jwt }),
    "/v1/auth/partner/handoff/exchange": () => Response.json({ token: `sessao-${newId()}` }),
    "/v1/auth/sign-out": () => Response.json({}),
    "/v1/audit/events/batch": () => Response.json({ accepted: 1, rejected: [] }),
    ...routes,
  };
  const fetchMock = vi.fn<typeof fetch>(async (input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    const answer = answers[pathname];
    if (!answer) throw new Error(`Expected a known Adaflow path, got ${pathname}`);
    return answer();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const cookiesOf = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

type RouteHandler = (request: Request) => Promise<Response>;

interface AuthRoute {
  GET: RouteHandler;
  POST: RouteHandler;
}

/** Percorre o login pelas rotas do app, até a troca do código. */
export async function exchangeCode(authRoute: AuthRoute): Promise<Response> {
  const base = `${validEnv.APP_URL}/api/adaflow-auth`;
  const login = await authRoute.GET(new Request(`${base}/login?returnTo=/notas`));
  const handoff = new URL(login.headers.get("location") ?? "");
  const callback = [...handoff.searchParams.values()].find((value) => value.startsWith(validEnv.APP_URL)) ?? "";
  const [state] = new URL(callback).searchParams.values();
  return authRoute.POST(
    new Request(`${base}/v1/auth/partner/handoff/exchange`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: validEnv.APP_URL, cookie: cookiesOf(login) },
      body: JSON.stringify({ code: "codigo", state }),
    }),
  );
}

/** Faz o login e devolve o cookie da sessão. */
export const signIn = async (authRoute: AuthRoute): Promise<string> => cookiesOf(await exchangeCode(authRoute));
