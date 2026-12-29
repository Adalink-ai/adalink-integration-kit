import {
  type AdaflowIdentity,
  AdaflowTokenError,
  createJwtVerifier,
  createSsoSessionProxy,
  type JwtVerifier,
  type SsoSessionProxy,
  SsoSessionUnavailableError,
} from "@adaflow/sdk";
import { type Env, getEnv } from "@/kernel/env";
import { AppError } from "@/kernel/errors";
import { isUuid } from "@/kernel/ids";
import type { VerifiedIdentity } from "../application/ports";

export interface AuthenticatedSession {
  identity: VerifiedIdentity;
  /** Nunca sai do servidor: nem em resposta, nem em log, nem em propriedade de componente de cliente. */
  token: string;
  expiresAt: Date;
  /** Identidade como o SDK a entrega, para `recordAppAccess`. */
  raw: AdaflowIdentity;
}

export interface AdaflowSession {
  proxy: SsoSessionProxy;
  authenticate(request: Request): Promise<AuthenticatedSession>;
}

const TIMEOUT_MS = 10_000;

/** Sem prazo, o Adaflow lento prenderia o pedido em vez de virar o aviso de indisponível. */
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });

export function createAdaflowSession(env: Env): AdaflowSession {
  const secure = env.APP_ORIGIN.startsWith("https:");
  const proxy = createSsoSessionProxy({
    gatewayUrl: env.ADAFLOW_GATEWAY_URL,
    secret: env.ADAFLOW_SESSION_SECRET,
    // O navegador só aceita o prefixo __Host- com HTTPS; ele impede um app irmão de plantar este cookie.
    cookieName: secure ? "__Host-app_session" : "app_session",
    secure,
    serverLogin: { adaflowUrl: env.ADAFLOW_URL, appUrl: env.APP_URL },
    fetch: fetchWithTimeout,
  });
  const verifier = createJwtVerifier({
    jwksUrl: env.ADAFLOW_JWKS_URL,
    issuer: env.ADAFLOW_JWT_ISSUER,
    authorizedParty: env.APP_ORIGIN,
    fetch: fetchWithTimeout,
  });

  return {
    proxy,
    async authenticate(request) {
      const token = await readToken(proxy, request);
      const raw = await verify(verifier, token);
      return { identity: toVerifiedIdentity(raw), token, expiresAt: raw.expiresAt, raw };
    },
  };
}

async function readToken(proxy: SsoSessionProxy, request: Request): Promise<string> {
  try {
    const token = await proxy.getJwt(request);
    if (token) return token;
  } catch (error) {
    if (!(error instanceof SsoSessionUnavailableError)) throw error;
    throw new AppError("SESSION_UNAVAILABLE", "Expected Adaflow to renew the session, got no answer", { cause: error });
  }
  throw new AppError("UNAUTHENTICATED", "Expected a session cookie, got none or an ended session");
}

async function verify(verifier: JwtVerifier, token: string): Promise<AdaflowIdentity> {
  try {
    return await verifier.verify(token);
  } catch (error) {
    if (!(error instanceof AdaflowTokenError)) throw error;
    // Sem as chaves públicas não dá para dizer que o token é falso: é indisponibilidade, não logout.
    const code = error.code === "jwks_unavailable" ? "SESSION_UNAVAILABLE" : "UNAUTHENTICATED";
    throw new AppError(code, `Expected a valid Adaflow token, got ${error.code}`, { cause: error });
  }
}

function toVerifiedIdentity(raw: AdaflowIdentity): VerifiedIdentity {
  if (!isUuid(raw.sub) || !raw.email) {
    throw new AppError("UNAUTHENTICATED", "Expected a token with UUID sub and email, got an incomplete one");
  }
  if (!isUuid(raw.organizationId)) {
    throw new AppError("ORGANIZATION_REQUIRED", "Expected organizationId in the token, got none");
  }
  return { userId: raw.sub, organizationId: raw.organizationId, email: raw.email, name: raw.name ?? raw.email };
}

let shared: AdaflowSession | undefined;

export function adaflowSession(): AdaflowSession {
  shared ??= createAdaflowSession(getEnv());
  return shared;
}
