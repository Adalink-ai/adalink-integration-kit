import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createResourceServer, type ResourceServerOptions } from './resource-server.js';

const ISSUER = 'https://adaflow.example.com/v1/auth';
const RESOURCE = 'https://po.adalink.app/api/mcp';
const METADATA_URL = 'https://po.adalink.app/.well-known/oauth-protected-resource/api/mcp';
const NOW = Date.UTC(2026, 11, 14, 12, 0, 0);
const nowSec = NOW / 1000;

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes).toString('base64url');

let privateKey: CryptoKey;
let publicJwk: JsonWebKey;
let otherPrivateKey: CryptoKey;

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  privateKey = pair.privateKey;
  publicJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const other = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  otherPrivateKey = other.privateKey;
});

async function sign(payload: Record<string, unknown>, key: CryptoKey = privateKey): Promise<string> {
  const head = b64url(JSON.stringify({ alg: 'EdDSA', kid: 'k1', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'Ed25519' }, key, new TextEncoder().encode(`${head}.${body}`)),
  );
  return `${head}.${body}.${b64url(sig)}`;
}

/** Claims de um access token de app, como o servidor de autorização emite. */
const claims = (extra: Record<string, unknown> = {}) => ({
  sub: 'user-1',
  org: 'org-1',
  azp: 'client-claude',
  scope: 'openid offline_access po.read',
  aud: RESOURCE,
  iss: ISSUER,
  iat: nowSec - 60,
  exp: nowSec + 840,
  ...extra,
});

function jwksFetch(status = 200) {
  return vi.fn(async (_url: string) => new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: 'k1' }] }), { status }));
}

function server(extra: Partial<ResourceServerOptions> = {}, fetchMock = jwksFetch()) {
  return createResourceServer({
    app: 'po-mcp',
    resource: RESOURCE,
    scopes: ['po.read', { name: 'po.write', description: 'Alterar pedidos' }],
    issuer: ISSUER,
    fetch: fetchMock as unknown as typeof fetch,
    now: () => NOW,
    ...extra,
  });
}

const request = (token?: string) =>
  new Request(RESOURCE, { headers: token ? { authorization: `Bearer ${token}` } : {} });

async function bodyOf(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createResourceServer: configuração', () => {
  it('normaliza o recurso como o cadastro da Adaflow e deriva os metadados', () => {
    const resource = server({ resource: 'https://PO.adalink.app/api/mcp/' });
    expect(resource.resource).toBe(RESOURCE);
    expect(resource.metadataPath).toBe('/.well-known/oauth-protected-resource/api/mcp');
    expect(resource.metadataUrl).toBe(METADATA_URL);
    expect(resource.issuer).toBe(ISSUER);
  });

  it('recurso na raiz do domínio fica sem caminho', () => {
    const resource = server({ resource: 'https://po.adalink.app/' });
    expect(resource.resource).toBe('https://po.adalink.app');
    expect(resource.metadataPath).toBe('/.well-known/oauth-protected-resource');
  });

  it('publica o documento RFC 9728 com os escopos de identificação e os do app', () => {
    expect(server().metadata()).toEqual({
      resource: RESOURCE,
      authorization_servers: [ISSUER],
      scopes_supported: ['openid', 'profile', 'email', 'offline_access', 'po.read', 'po.write'],
      bearer_methods_supported: ['header'],
      resource_name: 'po-mcp',
    });
    expect(server({ resourceName: 'Pedidos' }).metadata().resource_name).toBe('Pedidos');
  });

  it('metadataResponse devolve o documento em JSON, legível de outra origem', async () => {
    const response = server().metadataResponse();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await bodyOf(response)).toEqual(server().metadata());
  });

  it('usa o emissor de produção por padrão e o JWKS dele', async () => {
    const fetchMock = jwksFetch();
    const resource = createResourceServer({
      app: 'po-mcp',
      resource: RESOURCE,
      fetch: fetchMock as unknown as typeof fetch,
      now: () => NOW,
    });
    expect(resource.issuer).toBe('https://adaflow.adalink.ai/v1/auth');
    await resource.verify(request(await sign(claims())));
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://adaflow.adalink.ai/v1/auth/jwks');
  });

  it('lê emissor e JWKS do ambiente quando não vêm nas opções', async () => {
    vi.stubEnv('ADAFLOW_ISSUER', 'https://homolog.example.com/v1/auth/');
    vi.stubEnv('ADAFLOW_JWKS_URL', 'https://homolog.example.com/chaves');
    const fetchMock = jwksFetch();
    const resource = createResourceServer({
      app: 'po-mcp',
      resource: RESOURCE,
      fetch: fetchMock as unknown as typeof fetch,
      now: () => NOW,
    });
    expect(resource.issuer).toBe('https://homolog.example.com/v1/auth');
    await resource.verify(request(await sign(claims())));
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://homolog.example.com/chaves');
  });

  it.each([
    ['sem URL', 'api/mcp'],
    ['http fora de localhost', 'http://po.adalink.app/api/mcp'],
    ['com query', 'https://po.adalink.app/api/mcp?x=1'],
    ['com fragmento', 'https://po.adalink.app/api/mcp#a'],
    ['com credencial', 'https://user:pass@po.adalink.app/api/mcp'],
  ])('recusa resource %s', (_label, resource) => {
    expect(() => server({ resource })).toThrow(/resource/);
  });

  it('aceita http em localhost para desenvolvimento', () => {
    expect(server({ resource: 'http://localhost:3000/api/mcp' }).resource).toBe('http://localhost:3000/api/mcp');
  });

  it.each(['PO.read', 'poread', 'adalink.agents', ''])('recusa o escopo "%s"', (scope) => {
    expect(() => server({ scopes: [scope] })).toThrow(/escopo inválido/);
  });

  it('exige app e só aceita revogação por token', () => {
    expect(() => server({ app: ' ' })).toThrow(/app/);
    expect(() => server({ revocation: 'live' as unknown as 'token' })).toThrow(/revocation/);
    expect(() => server({ revocation: 'token' })).not.toThrow();
  });
});

describe('createResourceServer: verify', () => {
  it('aceita o token do app e devolve a identidade', async () => {
    const result = await server().verify(request(await sign(claims())), { scopes: ['po.read'] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.identity).toMatchObject({
      sub: 'user-1',
      organizationId: 'org-1',
      clientId: 'client-claude',
      scopes: ['openid', 'offline_access', 'po.read'],
    });
    expect(result.identity.email).toBeUndefined();
    expect(result.identity.expiresAt.getTime()).toBe((nowSec + 840) * 1000);
    expect(result.identity.claims.aud).toBe(RESOURCE);
  });

  it('aceita audiência em lista e cai em organizationId e client_id', async () => {
    const token = await sign(
      claims({ aud: ['https://adaflow.example.com/v1/auth/oauth2/userinfo', RESOURCE], org: undefined, organizationId: 'org-2', azp: undefined, client_id: 'client-x' }),
    );
    const result = await server().verify(request(token));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.identity.organizationId).toBe('org-2');
    expect(result.identity.clientId).toBe('client-x');
  });

  it('lê o token de headers em objeto simples (Node)', async () => {
    const token = await sign(claims());
    const result = await server().verify({ headers: { Authorization: `Bearer ${token}` } });
    expect(result.ok).toBe(true);
  });

  it('sem token: 401 com o desafio que aponta os metadados, sem error', async () => {
    const result = await server().verify(request());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(401);
    expect(result.reason).toBe('missing_token');
    expect(result.response.status).toBe(401);
    expect(result.response.headers.get('www-authenticate')).toBe(`Bearer resource_metadata="${METADATA_URL}"`);
    expect(await bodyOf(result.response)).toEqual({
      error: 'unauthorized',
      message: 'Faça login na Adaflow para usar este recurso.',
    });
  });

  it.each([
    ['esquema Basic', { authorization: 'Basic abc' }],
    ['Bearer vazio', { authorization: 'Bearer ' }],
    ['dois headers', { authorization: ['Bearer a', 'Bearer b'] }],
  ])('trata %s como ausência de token', async (_label, headers) => {
    const result = await server().verify({ headers });
    expect(result.ok ? null : result.reason).toBe('missing_token');
  });

  it.each([
    ['de outro app', () => claims({ aud: 'https://outro.adalink.app/api/mcp' }), 'invalid_audience'],
    ['de login da plataforma (sem aud)', () => claims({ aud: undefined }), 'invalid_audience'],
    ['de outro emissor', () => claims({ iss: 'https://falso.example.com/v1/auth' }), 'invalid_issuer'],
    ['expirado', () => claims({ exp: nowSec - 60 }), 'expired'],
    ['sem organização', () => claims({ org: undefined }), 'malformed'],
  ])('recusa token %s com 401 invalid_token', async (_label, build, reason) => {
    const result = await server().verify(request(await sign(build())), { scopes: ['po.read'] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(401);
    expect(result.reason).toBe(reason);
    expect(result.response.headers.get('www-authenticate')).toBe(
      `Bearer error="invalid_token", resource_metadata="${METADATA_URL}"`,
    );
    const body = await bodyOf(result.response);
    expect(body.error).toBe('invalid_token');
    expect(JSON.stringify(body)).not.toContain(reason);
  });

  it('recusa assinatura de outra chave e token malformado', async () => {
    const forged = await server().verify(request(await sign(claims(), otherPrivateKey)));
    expect(forged.ok ? null : forged.reason).toBe('invalid_signature');
    const garbage = await server().verify(request('nao-e-jwt'));
    expect(garbage.ok ? null : [garbage.status, garbage.reason]).toEqual([401, 'malformed']);
  });

  it('token válido sem o escopo da rota: 403 insufficient_scope', async () => {
    const result = await server().verify(request(await sign(claims())), { scopes: ['po.read', 'po.write'] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(403);
    expect(result.reason).toBe('insufficient_scope');
    expect(result.response.status).toBe(403);
    expect(result.response.headers.get('www-authenticate')).toBe(
      `Bearer error="insufficient_scope", scope="po.read po.write", resource_metadata="${METADATA_URL}"`,
    );
    expect((await bodyOf(result.response)).error).toBe('insufficient_scope');
  });

  it('sem escopo exigido, basta o token ser do recurso', async () => {
    const result = await server().verify(request(await sign(claims({ scope: 'openid' }))));
    expect(result.ok).toBe(true);
  });

  it('escopo não declarado na rota é erro de programação', async () => {
    await expect(server().verify(request(await sign(claims())), { scopes: ['po.delete'] })).rejects.toThrow(
      /não foi declarado/,
    );
  });

  it('JWKS fora do ar: 503 e ninguém entra', async () => {
    const result = await server({}, jwksFetch(500)).verify(request(await sign(claims())));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(503);
    expect(result.reason).toBe('jwks_unavailable');
    expect(result.response.status).toBe(503);
    expect(result.response.headers.get('www-authenticate')).toBeNull();
    expect(result.response.headers.get('retry-after')).toBe('30');
  });

  it('anuncia a URL de metadados informada, escapando o header', async () => {
    const result = await server({ metadataUrl: 'https://meta.adalink.app/a"b' }).verify(request());
    expect(result.ok ? null : result.response.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://meta.adalink.app/a\\"b"',
    );
  });

  it('busca o JWKS uma vez para várias verificações', async () => {
    const fetchMock = jwksFetch();
    const resource = server({}, fetchMock);
    const token = await sign(claims());
    await resource.verify(request(token));
    await resource.verify(request(token));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
