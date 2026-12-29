import { describe, expect, it, vi } from 'vitest';
import { createSsoSessionProxy, SsoSessionUnavailableError } from './sso-session-proxy.js';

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

describe('createSsoSessionProxy com o JWT só no servidor', () => {
  const NOW = Date.UTC(2026, 11, 22, 12, 0, 0);
  const jwt = (id: string, expMs: number) =>
    `h.${Buffer.from(JSON.stringify({ id, exp: expMs / 1000 })).toString('base64url')}.s`;
  const appRequest = (cookie: string) => new Request('https://app.test/api/documentos', { headers: { cookie } });

  const serverLogin = { adaflowUrl: 'https://adaflow.test', appUrl: 'https://app.test' };

  async function begin(proxy: ReturnType<typeof createSsoSessionProxy>, query = '') {
    const res = await proxy.handleOrNotFound(new Request(`${APP}/login${query}`));
    const handoff = new URL(res.headers.get('location') ?? '');
    const callback = new URL(handoff.searchParams.get('redirect-url') ?? '');
    return { res, handoff, callback, cookie: cookieFrom(res), state: callback.searchParams.get('adaflow_state') };
  }
  const finish = (proxy: ReturnType<typeof createSsoSessionProxy>, state: unknown, cookie: string) =>
    proxy.handleOrNotFound(
      new Request(`${APP}/v1/auth/partner/handoff/exchange`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ code: 'codigo-1', state }),
      }),
    );

  async function loggedIn(clock: { now: number }, ...renewals: Response[]) {
    const { fetchMock, calls } = gatewayAnswers(Response.json({ token: 'sessao-7-dias' }), ...renewals);
    const proxy = createSsoSessionProxy({
      gatewayUrl: GATEWAY,
      secret: SECRET,
      serverLogin,
      fetch: fetchMock,
      now: () => clock.now,
    });
    const login = await begin(proxy);
    const cookie = cookieFrom(await finish(proxy, login.state, login.cookie));
    return { proxy, cookie, calls };
  }

  it('começa o login com estado em cookie que o JavaScript não lê e volta ao caminho pedido', async () => {
    const { fetchMock, calls } = gatewayAnswers(Response.json({ token: 'sessao-7-dias' }));
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, serverLogin, fetch: fetchMock });
    const login = await begin(proxy, `?returnTo=${encodeURIComponent('/itens?faixa=30')}`);
    expect(login.res.status).toBe(302);
    expect(login.handoff.origin + login.handoff.pathname).toBe('https://adaflow.test/sso/handoff');
    expect(login.callback.origin + login.callback.pathname).toBe('https://app.test/auth/callback');
    expect(login.res.headers.get('set-cookie')).toMatch(
      /^__Host-adaflow_login=[A-Za-z0-9_-]+; Path=\/; Max-Age=600; HttpOnly; SameSite=Lax; Secure$/,
    );
    const res = await finish(proxy, login.state, login.cookie);
    expect(await res.json()).toEqual({ ok: true, returnTo: '/itens?faixa=30' });
    expect(res.headers.getSetCookie()).toHaveLength(2);
    expect(res.headers.getSetCookie()[1]).toContain('__Host-adaflow_login=; Path=/; Max-Age=0');
    expect(new Headers(calls[0]?.init?.headers).get('origin')).toBe('https://app.test');
  });

  it('recusa estado ausente, trocado ou de outro navegador, sem gastar o código', async () => {
    const { fetchMock, calls } = gatewayAnswers();
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, serverLogin, fetch: fetchMock });
    const mine = await begin(proxy);
    const other = await begin(proxy);
    for (const [state, cookie] of [
      [undefined, mine.cookie],
      [other.state, mine.cookie],
      [mine.state, ''],
      [mine.state, '__Host-adaflow_login=adulterado'],
    ] as const) {
      const res = await finish(proxy, state, cookie);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'state_mismatch' });
    }
    expect(calls).toHaveLength(0);
  });

  it.each(['https://mal.test', '//mal.test', '/\\mal.test', '/\t/mal.test', 'painel', ''])(
    'returnTo externo ou torto vira a raiz: %j',
    async (returnTo) => {
      const { fetchMock } = gatewayAnswers(Response.json({ token: 'sessao-7-dias' }));
      const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET, serverLogin, fetch: fetchMock });
      const login = await begin(proxy, `?returnTo=${encodeURIComponent(returnTo)}`);
      const res = await finish(proxy, login.state, login.cookie);
      expect(await res.json()).toEqual({ ok: true, returnTo: '/' });
    },
  );

  it('sem serverLogin a rota de login não existe', async () => {
    const proxy = createSsoSessionProxy({ gatewayUrl: GATEWAY, secret: SECRET });
    expect((await proxy.handleOrNotFound(new Request(`${APP}/login`))).status).toBe(404);
  });

  it('não entrega o JWT ao navegador', async () => {
    const { proxy, cookie, calls } = await loggedIn({ now: NOW });
    const res = await proxy.handleOrNotFound(new Request(`${APP}/v1/auth/token`, { headers: { cookie } }));
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(1);
  });

  it('renova uma vez para chamadas simultâneas, reaproveita e renova perto de vencer', async () => {
    const clock = { now: NOW };
    const first = jwt('a', NOW + 900_000);
    const second = jwt('b', NOW + 1_800_000);
    const { proxy, cookie, calls } = await loggedIn(
      clock,
      Response.json({ token: first }),
      Response.json({ token: second }),
    );
    const answers = await Promise.all([proxy.getJwt(appRequest(cookie)), proxy.getJwt(appRequest(cookie))]);
    expect(answers).toEqual([first, first]);
    expect(await proxy.getJwt(appRequest(cookie))).toBe(first);
    expect(calls).toHaveLength(2);
    clock.now = NOW + 880_000;
    expect(await proxy.getJwt(appRequest(cookie))).toBe(second);
    expect(calls).toHaveLength(3);
  });

  it('sem cookie ou com sessão recusada devolve null', async () => {
    const { proxy, cookie } = await loggedIn({ now: NOW }, new Response(null, { status: 401 }));
    expect(await proxy.getJwt(appRequest(''))).toBeNull();
    expect(await proxy.getJwt(appRequest('adaflow_session=adulterado'))).toBeNull();
    expect(await proxy.getJwt(appRequest(cookie))).toBeNull();
  });

  it('gateway fora do ar não vira sessão morta, e a próxima chamada tenta de novo', async () => {
    const token = jwt('a', NOW + 900_000);
    const { proxy, cookie } = await loggedIn(
      { now: NOW },
      new Response(null, { status: 502 }),
      Response.json({ token }),
    );
    await expect(proxy.getJwt(appRequest(cookie))).rejects.toBeInstanceOf(SsoSessionUnavailableError);
    expect(await proxy.getJwt(appRequest(cookie))).toBe(token);
  });

  it('sair descarta o JWT guardado', async () => {
    const { proxy, cookie } = await loggedIn(
      { now: NOW },
      Response.json({ token: jwt('a', NOW + 900_000) }),
      new Response(null, { status: 200 }),
      new Response(null, { status: 401 }),
    );
    await proxy.getJwt(appRequest(cookie));
    await proxy.handleOrNotFound(
      new Request(`${APP}/v1/auth/sign-out`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: '{}',
      }),
    );
    expect(await proxy.getJwt(appRequest(cookie))).toBeNull();
  });
});
