/**
 * Lado servidor da sessão SSO (0.9): guarda a sessão de 7 dias (`sso-app`) no
 * backend do app, como o guia da plataforma exige, em vez de no navegador.
 *
 * Atende as três rotas que o `createSsoSession({ backendSession: true })`
 * chama em `authUrl`:
 *
 * - `POST …/v1/auth/partner/handoff/exchange` — troca o `#sso_code` no gateway
 *   e grava o token da sessão num cookie `httpOnly` cifrado;
 * - `GET  …/v1/auth/token` — renova o JWT de 15 minutos com a sessão do cookie;
 * - `POST …/v1/auth/sign-out` — encerra a sessão no gateway e apaga o cookie.
 *
 * O cookie é selado com AES-GCM (WebCrypto) a partir de `secret`: sem a chave
 * ninguém lê nem forja o token, e o JavaScript da página não o vê
 * (`HttpOnly`). Funciona em qualquer runtime com `Request`/`Response` e
 * `crypto.subtle` (Node 18.17+, Next.js route handlers, edge).
 *
 * Uso típico (Next.js, `app/api/adaflow-auth/[...path]/route.ts`):
 *
 *     const proxy = createSsoSessionProxy({ gatewayUrl, secret: process.env.ADAFLOW_SESSION_SECRET! });
 *     export const GET = (req: Request) => proxy.handleOrNotFound(req);
 *     export const POST = GET;
 *
 * e no navegador: `createSsoSession({ adaflowUrl, authUrl: '/api/adaflow-auth', backendSession: true })`.
 */

const EXCHANGE_PATH = '/v1/auth/partner/handoff/exchange';
const TOKEN_PATH = '/v1/auth/token';
const SIGN_OUT_PATH = '/v1/auth/sign-out';
const DEFAULT_COOKIE_NAME = 'adaflow_session';
const DEFAULT_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const MIN_SECRET_LENGTH = 32;
const IV_BYTES = 12;

export interface SsoSessionProxyOptions {
  /** Base do API Gateway do Adaflow (onde ficam as rotas `/v1/auth/*`). */
  gatewayUrl: string;
  /** Segredo do app (32+ caracteres) que sela o cookie. Nunca vai ao navegador. */
  secret: string;
  /** Nome do cookie. Default: `adaflow_session`. */
  cookieName?: string;
  /** `Secure` no cookie. Default: `true`; desligue só em `http://localhost`. */
  secure?: boolean;
  /** `Path` do cookie. Default: `/`. */
  cookiePath?: string;
  /** Vida do cookie em segundos. Default: 7 dias, a vida da sessão `sso-app`. */
  maxAgeSeconds?: number;
  /** `fetch` injetável (testes). */
  fetch?: typeof fetch;
}

export interface SsoSessionProxy {
  /** Atende uma das três rotas; `null` quando o pedido não é para nenhuma delas. */
  handle(request: Request): Promise<Response | null>;
  /** Como `handle`, mas responde 404 para rotas que não são da sessão. */
  handleOrNotFound(request: Request): Promise<Response>;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array | null {
  try {
    const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...extraHeaders },
  });
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
}

/** Cria o proxy da sessão SSO para o backend do app. */
export function createSsoSessionProxy(options: SsoSessionProxyOptions): SsoSessionProxy {
  if (typeof options.secret !== 'string' || options.secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`createSsoSessionProxy: secret precisa de ${MIN_SECRET_LENGTH}+ caracteres`);
  }
  const gateway = options.gatewayUrl.replace(/\/$/, '');
  const cookieName = options.cookieName ?? DEFAULT_COOKIE_NAME;
  const secure = options.secure ?? true;
  const cookiePath = options.cookiePath ?? '/';
  const maxAge = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  const doFetch = options.fetch ?? fetch;

  let keyPromise: Promise<CryptoKey> | null = null;
  const key = (): Promise<CryptoKey> => {
    keyPromise ??= crypto.subtle
      .digest('SHA-256', new TextEncoder().encode(options.secret))
      .then((raw) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
    return keyPromise;
  };

  const seal = async (token: string): Promise<string> => {
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const sealed = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), new TextEncoder().encode(token)),
    );
    const out = new Uint8Array(iv.length + sealed.length);
    out.set(iv);
    out.set(sealed, iv.length);
    return toBase64Url(out);
  };

  const unseal = async (value: string | null): Promise<string | null> => {
    const bytes = value === null ? null : fromBase64Url(value);
    if (!bytes || bytes.length <= IV_BYTES) return null;
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: bytes.slice(0, IV_BYTES) },
        await key(),
        bytes.slice(IV_BYTES),
      );
      return new TextDecoder().decode(plain);
    } catch {
      // Cookie adulterado, de outro segredo ou rotacionado: equivale a sem sessão.
      return null;
    }
  };

  const cookie = (value: string, age: number): string =>
    [
      `${cookieName}=${value}`,
      `Path=${cookiePath}`,
      `Max-Age=${age}`,
      'HttpOnly',
      'SameSite=Lax',
      ...(secure ? ['Secure'] : []),
    ].join('; ');
  const clearCookie = (): string => cookie('', 0);

  // POST só com JSON: um formulário de outro site não consegue mandar esse tipo sem preflight.
  const isJsonPost = (request: Request): boolean =>
    request.method === 'POST' && (request.headers.get('content-type') ?? '').includes('application/json');

  const exchange = async (request: Request): Promise<Response> => {
    if (!isJsonPost(request)) return json(415, { error: 'expected_json_post' });
    let code: unknown;
    try {
      code = ((await request.json()) as { code?: unknown }).code;
    } catch {
      code = undefined;
    }
    if (typeof code !== 'string' || code.length === 0) return json(400, { error: 'missing_code' });
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    // O código é amarrado à origin do app: repassa a do navegador.
    const origin = request.headers.get('origin');
    if (origin) headers.origin = origin;
    const res = await doFetch(`${gateway}${EXCHANGE_PATH}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ code }),
    });
    if (!res.ok) return json(res.status === 400 || res.status === 401 ? res.status : 502, { error: 'exchange_failed' });
    const token = ((await res.json()) as { token?: unknown }).token;
    if (typeof token !== 'string' || token.length === 0) return json(502, { error: 'exchange_without_session' });
    return json(200, { ok: true }, { 'set-cookie': cookie(await seal(token), maxAge) });
  };

  const renew = async (request: Request): Promise<Response> => {
    const session = await unseal(readCookie(request, cookieName));
    if (!session) return json(401, { error: 'no_session' }, { 'set-cookie': clearCookie() });
    const res = await doFetch(`${gateway}${TOKEN_PATH}`, { headers: { authorization: `Bearer ${session}` } });
    if (res.status === 401 || res.status === 403) {
      return json(401, { error: 'session_expired' }, { 'set-cookie': clearCookie() });
    }
    if (!res.ok) return json(502, { error: 'renew_failed' });
    const token = ((await res.json()) as { token?: unknown }).token;
    if (typeof token !== 'string' || token.length === 0) return json(502, { error: 'renew_without_token' });
    return json(200, { token });
  };

  const signOut = async (request: Request): Promise<Response> => {
    if (!isJsonPost(request)) return json(415, { error: 'expected_json_post' });
    const session = await unseal(readCookie(request, cookieName));
    if (session) {
      // Melhor esforço: a sessão também vence sozinha; o cookie sai de qualquer jeito.
      await doFetch(`${gateway}${SIGN_OUT_PATH}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${session}`, 'content-type': 'application/json' },
        body: '{}',
      }).catch(() => undefined);
    }
    return new Response(null, { status: 204, headers: { 'set-cookie': clearCookie(), 'cache-control': 'no-store' } });
  };

  const handle = async (request: Request): Promise<Response | null> => {
    const path = new URL(request.url).pathname;
    if (path.endsWith(EXCHANGE_PATH)) return exchange(request);
    if (path.endsWith(TOKEN_PATH) && request.method === 'GET') return renew(request);
    if (path.endsWith(SIGN_OUT_PATH)) return signOut(request);
    return null;
  };

  return {
    handle,
    async handleOrNotFound(request: Request): Promise<Response> {
      return (await handle(request)) ?? json(404, { error: 'not_found' });
    },
  };
}
