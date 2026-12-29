/**
 * Helpers de SSO handoff (lado browser do app integrado).
 * O Adaflow é o Identity Provider: o app redireciona para o handoff e recebe
 * o JWT de volta no fragment `#sso_token=` — que não vai ao servidor nem vaza
 * por Referer. Ver seção 1 do guia de apps integrados.
 */

/** Monta a URL de handoff para redirecionar o browser ao Adaflow. */
export function buildHandoffUrl(adaflowBaseUrl: string, redirectUrl: string): string {
  const base = adaflowBaseUrl.replace(/\/$/, '');
  return `${base}/sso/handoff?redirect-url=${encodeURIComponent(redirectUrl)}`;
}

export interface ConsumeSsoTokenOptions {
  /** Limpa o fragment da URL após extrair o token (default: true — recomendado). */
  cleanUrl?: boolean;
}

/**
 * Extrai o `sso_token` do fragment da URL atual (página de callback) e, por
 * padrão, limpa o fragment do histórico do browser. Retorna `null` se não há
 * token. Uso exclusivo em browser.
 */
export function consumeSsoToken(options: ConsumeSsoTokenOptions = {}): string | null {
  if (typeof window === 'undefined') {
    throw new Error('consumeSsoToken só funciona em browser (window indisponível).');
  }
  const params = new URLSearchParams(window.location.hash.slice(1));
  const raw = params.get('sso_token');
  if (!raw) return null;

  if (options.cleanUrl !== false) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return decodeURIComponent(raw);
}

/** O que o handoff entrega no fragment. */
export interface SsoFragment {
  /** JWT de 15 minutos (`#sso_token=`). */
  token: string;
  /**
   * Código de uso único (`#sso_code=`) que vira a sessão de 7 dias do app, ou
   * `null` quando o Adaflow não o emitiu (versão anterior ou falha).
   */
  code: string | null;
}

/**
 * Como `consumeSsoToken`, mas devolve também o `sso_code`. O código precisa
 * ser lido ANTES de limpar a URL. Retorna `null` se o fragment não traz token.
 */
export function consumeSsoFragment(options: ConsumeSsoTokenOptions = {}): SsoFragment | null {
  if (typeof window === 'undefined') {
    throw new Error('consumeSsoFragment só funciona em browser (window indisponível).');
  }
  const params = new URLSearchParams(window.location.hash.slice(1));
  const raw = params.get('sso_token');
  if (!raw) return null;
  const code = params.get('sso_code');

  if (options.cleanUrl !== false) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return { token: decodeURIComponent(raw), code: code ? decodeURIComponent(code) : null };
}

/** Parâmetro que leva o estado do login até a página de callback. */
export const SERVER_LOGIN_STATE_PARAM = 'adaflow_state';

export type ServerLoginResult =
  /** `returnTo`: caminho interno pedido no início do login (default `/`). */
  | { ok: true; returnTo: string }
  /**
   * `no_code`: a volta não trouxe o código. `rejected`: código vencido ou login
   * que não começou neste navegador; ofereça entrar de novo. `unavailable`: o
   * Adaflow ou o app não respondeu.
   */
  | { ok: false; reason: 'no_code' | 'rejected' | 'unavailable' };

let serverLoginInFlight: Promise<ServerLoginResult> | null = null;

/**
 * Página de callback do login conduzido pelo servidor
 * (`createSsoSessionProxy({ serverLogin })`): manda o código ao backend do app
 * (`authUrl`), que guarda a sessão no cookie. O JWT do fragment é descartado
 * sem ser guardado, e a URL é limpa em todos os casos.
 */
export function completeServerLogin(options: { authUrl: string }): Promise<ServerLoginResult> {
  // O StrictMode do React roda o efeito duas vezes, e o código só vale uma.
  serverLoginInFlight ??= exchangeServerLogin(options.authUrl).finally(() => {
    serverLoginInFlight = null;
  });
  return serverLoginInFlight;
}

async function exchangeServerLogin(authUrl: string): Promise<ServerLoginResult> {
  const url = new URL(window.location.href);
  const code = new URLSearchParams(url.hash.slice(1)).get('sso_code');
  const state = url.searchParams.get(SERVER_LOGIN_STATE_PARAM);
  url.searchParams.delete(SERVER_LOGIN_STATE_PARAM);
  window.history.replaceState(null, '', url.pathname + url.search);
  if (!code) return { ok: false, reason: 'no_code' };
  try {
    const res = await fetch(`${authUrl.replace(/\/$/, '')}/v1/auth/partner/handoff/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: decodeURIComponent(code), state }),
      credentials: 'include',
    });
    if (!res.ok) return { ok: false, reason: res.status >= 500 ? 'unavailable' : 'rejected' };
    const { returnTo } = (await res.json()) as { returnTo?: unknown };
    return { ok: true, returnTo: typeof returnTo === 'string' ? returnTo : '/' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
