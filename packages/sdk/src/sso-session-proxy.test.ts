import { describe, expect, it, vi } from 'vitest';
import { createSsoSessionProxy } from './sso-session-proxy.js';

const GATEWAY = 'https://gateway.test';
const APP = 'https://app.test/api/adaflow-auth';
const SECRET = 'segredo-do-app-com-mais-de-trinta-e-dois-caracteres';

function gatewayAnswers(...responses: Response[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return Promise.resolve(responses.shift() ?? new Response(null, { status: 500 }));
  });
  return { fetchMock, calls };
}

function exchangeRequest(code: unknown, contentType = 'application/json') {
  return new Request(`${APP}/v1/auth/partner/handoff/exchange`, {
    method: 'POST',
    headers: { 'content-type': contentType, origin: 'https://app.test' },
    body: JSON.stringify({ code }),
  });
}

function cookieFrom(res: Response): string {
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

describe('createSsoSessionProxy', () => {
  it('recusa segredo curto', () => {
    expect(() => createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: 'curto' })).toThrow(/32\+/);
  });

  it('troca o código no gateway, repassa a origin e guarda a sessão em cookie httpOnly cifrado', async () => {
    const { fetchMock, calls } = gatewayAnswers(Response.json({ token: 'sessao-7-dias' }));
    const proxy = createSsoSessionProxy({ gatewayUrl: `${GATEWAY}/`, secret: SECRET, fetch: fetchMock });
    const res = await proxy.handleOrNotFound(exchangeRequest('codigo-1'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls[0]?.url).toBe(`${GATEWAY}/v1/auth/partner/handoff/exchange`);
    expect(new Headers(calls[0]?.init?.headers).get('origin')).toBe('https://app.test');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^adaflow_session=[A-Za-z0-9_-]+; Path=\/; Max-Age=604800; HttpOnly; SameSite=Lax; Secure$/);
    expect(setCookie).not.toContain('sessao-7-dias');
  });

  it('renova o JWT com a sessão do cookie, sem expor a sessão', async () => {
    const { fetchMock, calls } = gatewayAnswers(
      Response.json({ token: 'sessao-7-dias' }),
      Response.json({ token: 'jwt-novo' }),
    );
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: fetchMock });
    const cookie = cookieFrom(await proxy.handleOrNotFound(exchangeRequest('codigo-1')));
    const res = await proxy.handleOrNotFound(new Request(`${APP}/v1/auth/token`, { headers: { cookie } }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ token: 'jwt-novo' });
    expect(new Headers(calls[1]?.init?.headers).get('authorization')).toBe('Bearer sessao-7-dias');
  });

  it('sem cookie, com cookie adulterado ou de outro segredo, responde 401 e apaga o cookie', async () => {
    const { fetchMock } = gatewayAnswers(Response.json({ token: 'sessao-7-dias' }));
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: fetchMock });
    const other = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: `${SECRET}-outro`, fetch: fetchMock });
    const cookie = cookieFrom(await proxy.handleOrNotFound(exchangeRequest('codigo-1')));
    for (const header of ['', 'adaflow_session=adulterado', cookie]) {
      const target = header === cookie ? other : proxy;
      const res = await target.handleOrNotFound(new Request(`${APP}/v1/auth/token`, { headers: { cookie: header } }));
      expect(res.status).toBe(401);
      expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sessão recusada pelo gateway vira 401 com cookie apagado; falha do gateway vira 502', async () => {
    const { fetchMock } = gatewayAnswers(
      Response.json({ token: 'sessao-7-dias' }),
      new Response(null, { status: 401 }),
      Response.json({ token: 'sessao-7-dias' }),
      new Response(null, { status: 503 }),
    );
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: fetchMock, secure: false });
    for (const expected of [401, 502]) {
      const cookie = cookieFrom(await proxy.handleOrNotFound(exchangeRequest('codigo')));
      const res = await proxy.handleOrNotFound(new Request(`${APP}/v1/auth/token`, { headers: { cookie } }));
      expect(res.status).toBe(expected);
    }
  });

  it('recusa troca sem JSON ou sem código, e repassa a recusa do gateway', async () => {
    const { fetchMock } = gatewayAnswers(new Response(null, { status: 401 }), Response.json({}));
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: fetchMock });
    expect((await proxy.handleOrNotFound(exchangeRequest('codigo', 'text/plain'))).status).toBe(415);
    expect((await proxy.handleOrNotFound(exchangeRequest(''))).status).toBe(400);
    expect((await proxy.handleOrNotFound(exchangeRequest('vencido'))).status).toBe(401);
    expect((await proxy.handleOrNotFound(exchangeRequest('sem-sessao'))).status).toBe(502);
  });

  it('sai encerrando a sessão no gateway e apagando o cookie, mesmo se o gateway falhar', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(Response.json({ token: 'sessao-7-dias' }))
      .mockRejectedValueOnce(new Error('rede'));
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: fetchMock });
    const cookie = cookieFrom(await proxy.handleOrNotFound(exchangeRequest('codigo')));
    const res = await proxy.handleOrNotFound(
      new Request(`${APP}/v1/auth/sign-out`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(`${GATEWAY}/v1/auth/sign-out`);
  });

  it('ignora rotas que não são da sessão', async () => {
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, fetch: vi.fn() });
    expect(await proxy.handle(new Request(`${APP}/outra`))).toBeNull();
    expect((await proxy.handleOrNotFound(new Request(`${APP}/outra`))).status).toBe(404);
  });
});
