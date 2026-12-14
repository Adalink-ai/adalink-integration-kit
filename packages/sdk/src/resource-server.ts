/**
 * App como recurso protegido pelo login da Adaflow (OAuth 2.1, RFC 9728 e RFC 6750).
 *
 * O app cadastrado na Adaflow recebe, em cada requisição, um access token emitido
 * pelo servidor de autorização da plataforma para a URL do próprio app (`aud`).
 * Aqui o app:
 *   - publica os metadados que dizem ao cliente (claude.ai, ChatGPT, Claude Code)
 *     onde fazer o login (`metadata()`);
 *   - confere o token de cada requisição e devolve a identidade, ou a resposta
 *     401/403 pronta, no formato que os clientes MCP entendem (`verify()`).
 *
 * Quem decide QUEM entra é a Adaflow, na emissão do token. O app só confere que o
 * token é dela, é para ele, está válido e traz o escopo pedido. Sem rede além do
 * JWKS em cache, sem dependência de runtime e sem guardar token.
 *
 * O token vale 15 minutos e é conferido sem consultar a plataforma: quem perde o
 * acesso continua entrando até o token vencer.
 */
import { AdaflowTokenError, createJwtVerifier, type AdaflowTokenErrorCode } from './jwt-verifier.js';

/** Emissor de produção: a origem do Adaflow mais o caminho do servidor de autorização. */
export const DEFAULT_RESOURCE_ISSUER = 'https://adaflow.adalink.ai/v1/auth';

/** Escopos de identificação que o servidor de autorização aceita para todo recurso. */
export const RESOURCE_IDENTITY_SCOPES = ['openid', 'profile', 'email', 'offline_access'] as const;

const WELL_KNOWN_PREFIX = '/.well-known/oauth-protected-resource';

/** Mesmo formato exigido no cadastro do recurso do app: `dominio.acao` em minúsculas. */
const SCOPE_NAME_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;

/** Prefixo reservado aos recursos da própria plataforma. */
const RESERVED_SCOPE_PREFIX = 'adalink.';

/** Escopo do app, com o nome cadastrado na Adaflow. */
export interface ResourceScope {
  name: string;
  description?: string;
}

export interface ResourceServerOptions {
  /** Slug do app na Adaflow. Vira o nome do recurso nos metadados quando `resourceName` falta. */
  app: string;
  /**
   * URL do recurso, IDÊNTICA à cadastrada no app na Adaflow. É a audiência (`aud`)
   * exigida do token. Sem query, sem fragmento; barra final é ignorada.
   */
  resource: string;
  /** Escopos do app, como cadastrados na Adaflow. Entram nos metadados. */
  scopes?: Array<string | ResourceScope>;
  /** Emissor esperado (`iss`). Default: env `ADAFLOW_ISSUER`, depois produção. */
  issuer?: string;
  /** URL do JWKS. Default: env `ADAFLOW_JWKS_URL`, depois `<issuer>/jwks`. */
  jwksUrl?: string;
  /** Nome legível do recurso nos metadados. Default: `app`. */
  resourceName?: string;
  /**
   * URL pública dos metadados, anunciada no `WWW-Authenticate`. Default: a origem do
   * recurso mais `metadataPath`. Informe só se os metadados forem servidos em outra origem.
   */
  metadataUrl?: string;
  /**
   * Como a revogação é tratada. Só `'token'` existe hoje: o token vale até vencer
   * (15 minutos). A consulta ao vivo depende de uma rota da plataforma que ainda não existe.
   */
  revocation?: 'token';
  /** Folga de relógio em segundos para `exp`/`nbf`. Default: 5. */
  clockToleranceSec?: number;
  /** Quanto tempo o JWKS fica em cache, em ms. Default: 10 min. */
  cacheTtlMs?: number;
  /** Intervalo mínimo, em ms, entre buscas forçadas por `kid` desconhecido. Default: 30 s. */
  refetchCooldownMs?: number;
  fetch?: typeof fetch;
  /** Relógio injetável (testes). */
  now?: () => number;
}

/** Documento RFC 9728 do recurso. */
export interface ProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  scopes_supported: string[];
  bearer_methods_supported: ['header'];
  resource_name: string;
}

/** Quem está chamando, tirado de um token válido para este recurso. */
export interface ResourceIdentity {
  /** Id do usuário na plataforma. */
  sub: string;
  /** Organização em nome da qual o token foi emitido. */
  organizationId: string;
  /** Escopos concedidos (os de identificação e os do app). */
  scopes: string[];
  /** Cliente OAuth que pediu o token (claude.ai, ChatGPT...). */
  clientId?: string;
  /** O token de acesso não traz e-mail, nome nem papel hoje: trate como opcionais. */
  email?: string;
  name?: string;
  role?: string;
  issuedAt?: Date;
  expiresAt: Date;
  /** Payload completo, para claims que o SDK não tipa. */
  claims: Record<string, unknown>;
}

export type ResourceDenialReason = AdaflowTokenErrorCode | 'missing_token' | 'insufficient_scope';

export type ResourceVerifyResult =
  | { ok: true; identity: ResourceIdentity }
  | {
      ok: false;
      /** 401: sem token ou token recusado. 403: falta escopo. 503: JWKS indisponível. */
      status: 401 | 403 | 503;
      /** Motivo técnico, para o log do app. Nunca vai no corpo da resposta. */
      reason: ResourceDenialReason;
      /** Resposta pronta para devolver ao cliente. */
      response: Response;
    };

type HeaderBag = Headers | Record<string, string | string[] | undefined>;

/** Um `Request` web, um `IncomingMessage` do Node ou qualquer objeto com `headers`. */
export interface ResourceRequest {
  headers: HeaderBag;
}

export interface ResourceVerifyOptions {
  /** Escopos que a rota exige. O token precisa trazer TODOS. */
  scopes?: string[];
}

export interface ResourceServer {
  /** URL do recurso, normalizada: a audiência exigida do token. */
  readonly resource: string;
  readonly issuer: string;
  /** Caminho onde o app deve servir os metadados (ex.: `/.well-known/oauth-protected-resource/api/mcp`). */
  readonly metadataPath: string;
  /** URL pública dos metadados, a que vai no `WWW-Authenticate`. */
  readonly metadataUrl: string;
  /** Documento RFC 9728. */
  metadata(): ProtectedResourceMetadata;
  /** Os metadados como resposta HTTP pronta (JSON, liberada para leitura de outra origem). */
  metadataResponse(): Response;
  /** Confere o `Authorization: Bearer` da requisição. Nunca lança por causa do token. */
  verify(request: ResourceRequest, options?: ResourceVerifyOptions): Promise<ResourceVerifyResult>;
}

function envVar(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const value = proc?.env?.[name];
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

function isLocalhost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

/**
 * Mesma normalização do cadastro na Adaflow: host em minúsculas e sem barra final.
 * A comparação com o `aud` é caractere a caractere, então as duas pontas precisam
 * chegar à mesma forma.
 */
function normalizeResource(raw: string): URL {
  const value = typeof raw === 'string' ? raw.trim() : '';
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      'createResourceServer: resource precisa ser a URL completa do recurso (ex.: https://meu-app.adalink.app/api/mcp).',
    );
  }
  if (url.username || url.password) {
    throw new Error('createResourceServer: resource não pode trazer usuário nem senha.');
  }
  if (value.includes('?') || value.includes('#')) {
    throw new Error('createResourceServer: resource não pode ter query nem fragmento.');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalhost(url.hostname))) {
    throw new Error('createResourceServer: resource precisa ser https (http só em localhost).');
  }
  return url;
}

function requireHttpUrl(value: string, label: string): string {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return value;
  } catch {
    // cai no erro abaixo
  }
  throw new Error(`createResourceServer: ${label} precisa ser uma URL http(s) completa.`);
}

function normalizeScopes(scopes: ResourceServerOptions['scopes']): string[] {
  const names: string[] = [];
  for (const entry of scopes ?? []) {
    const name = typeof entry === 'string' ? entry : entry?.name;
    if (typeof name !== 'string' || !SCOPE_NAME_PATTERN.test(name) || name.startsWith(RESERVED_SCOPE_PREFIX)) {
      throw new Error(
        `createResourceServer: escopo inválido "${String(name)}". Use o nome cadastrado na Adaflow, no formato dominio.acao (ex.: po.read).`,
      );
    }
    if (!names.includes(name)) names.push(name);
  }
  return names;
}

function readAuthorization(headers: HeaderBag): string | undefined {
  if (typeof (headers as Headers).get === 'function') {
    return (headers as Headers).get('authorization') ?? undefined;
  }
  for (const [key, value] of Object.entries(headers as Record<string, string | string[] | undefined>)) {
    if (key.toLowerCase() !== 'authorization') continue;
    // Dois headers Authorization é ambíguo: não escolhe um em silêncio.
    if (Array.isArray(value)) return value.length === 1 ? value[0] : undefined;
    return value;
  }
  return undefined;
}

function bearerToken(headers: HeaderBag): string | undefined {
  const raw = readAuthorization(headers)?.trim();
  if (!raw) return undefined;
  const match = /^Bearer\s+(\S+)$/i.exec(raw);
  return match?.[1];
}

/** Valor entre aspas de um header ASCII: tira o que não é imprimível e escapa `"` e `\`. */
function quoted(value: string): string {
  return `"${value.replace(/[^\x20-\x7e]/g, '').replace(/(["\\])/g, '\\$1')}"`;
}

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

function scopesOf(claim: unknown): string[] {
  if (typeof claim === 'string') return claim.split(/\s+/).filter((scope) => scope.length > 0);
  if (Array.isArray(claim)) return claim.filter((scope): scope is string => typeof scope === 'string' && scope.length > 0);
  return [];
}

function jsonResponse(status: number, body: Record<string, unknown>, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

const MESSAGES = {
  missing: 'Faça login na Adaflow para usar este recurso.',
  invalid: 'Seu acesso expirou ou não é válido para este recurso. Faça login novamente na Adaflow.',
  scope: 'Seu acesso não inclui a permissão necessária para esta ação.',
  unavailable: 'Não foi possível conferir seu acesso agora. Tente novamente em instantes.',
} as const;

/**
 * Cria o verificador do recurso. Um por processo: guarda o JWKS em cache.
 *
 * ```ts
 * const resource = createResourceServer({
 *   app: 'po-mcp',
 *   resource: 'https://po.adalink.app/api/mcp',
 *   scopes: ['po.read', 'po.write'],
 * });
 *
 * // GET /.well-known/oauth-protected-resource/api/mcp
 * export const GET = () => resource.metadataResponse();
 *
 * // rota protegida
 * const auth = await resource.verify(request, { scopes: ['po.read'] });
 * if (!auth.ok) return auth.response;
 * auth.identity.sub;
 * ```
 */
export function createResourceServer(options: ResourceServerOptions): ResourceServer {
  if (typeof options?.app !== 'string' || options.app.trim() === '') {
    throw new Error('createResourceServer: informe app (o slug do app na Adaflow).');
  }
  if (options.revocation !== undefined && options.revocation !== 'token') {
    throw new Error("createResourceServer: revocation só aceita 'token' nesta versão.");
  }

  const url = normalizeResource(options.resource);
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : '';
  // `URL` já devolve o host em minúsculas.
  const origin = `${url.protocol}//${url.host}`;
  const resource = `${origin}${path}`;
  const metadataPath = `${WELL_KNOWN_PREFIX}${path}`;
  const metadataUrl = options.metadataUrl
    ? requireHttpUrl(options.metadataUrl.trim(), 'metadataUrl')
    : `${origin}${metadataPath}`;

  const issuer = requireHttpUrl(
    (options.issuer ?? envVar('ADAFLOW_ISSUER') ?? DEFAULT_RESOURCE_ISSUER).trim().replace(/\/+$/, ''),
    'issuer',
  );
  const jwksUrl = requireHttpUrl((options.jwksUrl ?? envVar('ADAFLOW_JWKS_URL') ?? `${issuer}/jwks`).trim(), 'jwksUrl');
  const appScopes = normalizeScopes(options.scopes);
  const resourceName = options.resourceName?.trim() || options.app.trim();

  const verifier = createJwtVerifier({
    jwksUrl,
    issuer,
    audience: resource,
    clockToleranceSec: options.clockToleranceSec,
    cacheTtlMs: options.cacheTtlMs,
    refetchCooldownMs: options.refetchCooldownMs,
    fetch: options.fetch,
    now: options.now,
  });

  const metadataParam = `resource_metadata=${quoted(metadataUrl)}`;

  function metadata(): ProtectedResourceMetadata {
    return {
      resource,
      authorization_servers: [issuer],
      scopes_supported: [...RESOURCE_IDENTITY_SCOPES, ...appScopes],
      bearer_methods_supported: ['header'],
      resource_name: resourceName,
    };
  }

  function metadataResponse(): Response {
    return new Response(JSON.stringify(metadata()), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=300',
        // Clientes MCP em navegador leem os metadados de outra origem. O documento é público.
        'access-control-allow-origin': '*',
      },
    });
  }

  function unauthorized(reason: ResourceDenialReason): ResourceVerifyResult {
    const missing = reason === 'missing_token';
    return {
      ok: false,
      status: 401,
      reason,
      response: jsonResponse(
        401,
        { error: missing ? 'unauthorized' : 'invalid_token', message: missing ? MESSAGES.missing : MESSAGES.invalid },
        { 'www-authenticate': missing ? `Bearer ${metadataParam}` : `Bearer error="invalid_token", ${metadataParam}` },
      ),
    };
  }

  async function verify(request: ResourceRequest, verifyOptions: ResourceVerifyOptions = {}): Promise<ResourceVerifyResult> {
    const required = verifyOptions.scopes ?? [];
    for (const scope of required) {
      // Escopo errado na rota é erro de programação: melhor quebrar no primeiro teste
      // do que responder 403 para todo mundo em produção.
      if (!appScopes.includes(scope) && !(RESOURCE_IDENTITY_SCOPES as readonly string[]).includes(scope)) {
        throw new Error(`resource.verify: o escopo "${scope}" não foi declarado em createResourceServer({ scopes }).`);
      }
    }

    const token = request?.headers ? bearerToken(request.headers) : undefined;
    if (!token) return unauthorized('missing_token');

    let claims: Record<string, unknown>;
    let sub: string;
    let issuedAt: Date | undefined;
    let expiresAt: Date;
    let email: string | undefined;
    let name: string | undefined;
    let role: string | undefined;
    try {
      const verified = await verifier.verify(token);
      ({ claims, sub, issuedAt, expiresAt, email, name, role } = verified);
    } catch (err) {
      if (!(err instanceof AdaflowTokenError)) throw err;
      if (err.code === 'jwks_unavailable') {
        // Fail-closed: sem a chave pública não há como conferir, e ninguém entra.
        return {
          ok: false,
          status: 503,
          reason: err.code,
          response: jsonResponse(503, { error: 'temporarily_unavailable', message: MESSAGES.unavailable }, { 'retry-after': '30' }),
        };
      }
      return unauthorized(err.code);
    }

    const organizationId = str(claims.org) ?? str(claims.organizationId);
    // Token de acesso a recurso sempre traz a organização. Sem ela não é um token deste fluxo.
    if (!organizationId) return unauthorized('malformed');

    const scopes = scopesOf(claims.scope);
    const missing = required.filter((scope) => !scopes.includes(scope));
    if (missing.length > 0) {
      return {
        ok: false,
        status: 403,
        reason: 'insufficient_scope',
        response: jsonResponse(
          403,
          { error: 'insufficient_scope', message: MESSAGES.scope },
          {
            'www-authenticate': `Bearer error="insufficient_scope", scope=${quoted(required.join(' '))}, ${metadataParam}`,
          },
        ),
      };
    }

    return {
      ok: true,
      identity: {
        sub,
        organizationId,
        scopes,
        clientId: str(claims.azp) ?? str(claims.client_id),
        email,
        name,
        role,
        issuedAt,
        expiresAt,
        claims,
      },
    };
  }

  return { resource, issuer, metadataPath, metadataUrl, metadata, metadataResponse, verify };
}
