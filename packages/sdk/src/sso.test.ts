import { afterEach, describe, expect, it, vi } from 'vitest';
import { completeServerLogin, consumeSsoFragment, consumeSsoToken } from './sso.js';

function stubLocation(hash: string) {
  const replaceState = vi.fn();
  vi.stubGlobal('window', {
    location: { hash, pathname: '/auth/callback', search: '?next=%2F' },
    history: { replaceState },
  });
  return replaceState;
}

afterEach(() => vi.unstubAllGlobals());

describe('consumeSsoFragment', () => {
  it('lê sso_token e sso_code e limpa a URL', () => {
    const replaceState = stubLocation('#sso_token=a%2Fb&sso_code=c0d3');
    expect(consumeSsoFragment()).toEqual({ token: 'a/b', code: 'c0d3' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/auth/callback?next=%2F');
  });

  it('sem sso_code devolve code null (Adaflow anterior)', () => {
    stubLocation('#sso_token=tok');
    expect(consumeSsoFragment()).toEqual({ token: 'tok', code: null });
  });

  it('sem sso_token devolve null e não mexe na URL', () => {
    const replaceState = stubLocation('#sso_code=sozinho');
    expect(consumeSsoFragment()).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });

  it('consumeSsoToken continua devolvendo só o JWT', () => {
    stubLocation('#sso_token=tok&sso_code=c');
    expect(consumeSsoToken()).toBe('tok');
  });

  it('fora do browser lança', () => {
    expect(() => consumeSsoFragment()).toThrow(/browser/);
  });
});

describe('completeServerLogin', () => {
  const CALLBACK = 'https://meuapp.adalink.app/auth/callback?adaflow_state=e1';

  function stubBrowser(href: string, response: () => Promise<Response>) {
    const replaceState = vi.fn();
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) => response());
    vi.stubGlobal('window', { location: { href }, history: { replaceState } });
    vi.stubGlobal('fetch', fetchMock);
    return { replaceState, fetchMock };
  }
  const finish = () => completeServerLogin({ authUrl: '/api/adaflow-auth/' });

  it('manda código e estado uma vez só e limpa a URL', async () => {
    const { fetchMock, replaceState } = stubBrowser(`${CALLBACK}#sso_token=jwt&sso_code=c0d3`, () =>
      Promise.resolve(Response.json({ ok: true, returnTo: '/painel' })),
    );
    const expected = { ok: true, returnTo: '/painel' };
    expect(await Promise.all([finish(), finish()])).toEqual([expected, expected]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('/api/adaflow-auth/v1/auth/partner/handoff/exchange');
    expect(init).toMatchObject({ method: 'POST', body: '{"code":"c0d3","state":"e1"}', credentials: 'include' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/auth/callback');
  });

  it('sem código não chama o backend, mas limpa a URL', async () => {
    const { fetchMock, replaceState } = stubBrowser(`${CALLBACK}#sso_token=j`, () => Promise.reject(new Error()));
    expect(await finish()).toEqual({ ok: false, reason: 'no_code' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalled();
  });

  it.each([
    [() => Promise.resolve(new Response(null, { status: 400 })), 'rejected'],
    [() => Promise.resolve(new Response(null, { status: 502 })), 'unavailable'],
    [() => Promise.reject(new TypeError('rede')), 'unavailable'],
  ])('separa código recusado de plataforma fora (%#)', async (response, reason) => {
    stubBrowser(`${CALLBACK}#sso_code=c`, response);
    expect(await finish()).toEqual({ ok: false, reason });
  });
});
