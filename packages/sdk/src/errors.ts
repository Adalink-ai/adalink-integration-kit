/**
 * Erro de API do Adaflow. Normaliza os dois envelopes de erro da plataforma:
 * o envelope OpenAI (`{ error: { message, type, code } }`, usado em /v1/openai)
 * e o envelope padrão do gateway (`{ message, error, statusCode }`).
 */
export class AdaflowApiError extends Error {
  /** Status HTTP da resposta. */
  readonly status: number;
  /** Código estável quando disponível (ex.: `invalid_api_key`, `model_not_found`, `insufficient_quota`). */
  readonly code?: string;
  /** Corpo bruto da resposta, para diagnóstico. */
  readonly body?: unknown;
  /** Espera pedida pela plataforma (`Retry-After`), em ms. */
  readonly retryAfterMs?: number;

  constructor(message: string, status: number, code?: string, body?: unknown, retryAfterMs?: number) {
    super(message);
    this.name = 'AdaflowApiError';
    this.status = status;
    this.code = code;
    this.body = body;
    this.retryAfterMs = retryAfterMs;
  }

  /** Credencial inválida/expirada — com JWT, refaça o SSO handoff. */
  get isAuthError(): boolean {
    return this.status === 401;
  }

  /** Saldo de créditos insuficiente — condição do tenant, trate como aviso informativo. */
  get isInsufficientQuota(): boolean {
    return this.code === 'insufficient_quota';
  }

  /** Rate-limit — aplique backoff e tente de novo. */
  get isRateLimit(): boolean {
    return this.status === 429 && this.code !== 'insufficient_quota';
  }

  /** Sem permissão RBAC (ex.: leitura de Governança exige platform.audit.read). */
  get isPermissionError(): boolean {
    return this.status === 403;
  }

  /**
   * A sessão não tem o escopo da rota. Quem entrou antes de o escopo existir
   * precisa entrar de novo no app: renovar o JWT não basta.
   */
  get isScopeError(): boolean {
    return this.status === 403 && this.code === 'SCOPE_REQUIRED';
  }
}

interface OpenAiEnvelope {
  error?: { message?: string; code?: string };
}

interface GatewayEnvelope {
  message?: string | string[];
  error?: string;
  code?: string;
  /** Alguns 403 do gateway (módulo desligado, DLP) trazem o código aqui. */
  errorCode?: string;
}

/** `Retry-After` em ms, nos dois formatos do HTTP: segundos ou data. */
export function parseRetryAfterMs(res: Response): number | undefined {
  const raw = res.headers.get('retry-after')?.trim();
  if (!raw) return undefined;
  const seconds = Number(raw);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  return ms > 0 ? ms : undefined;
}

/** Constrói um AdaflowApiError a partir de uma Response não-2xx. */
export async function errorFromResponse(res: Response): Promise<AdaflowApiError> {
  let body: unknown;
  let message = `HTTP ${res.status}`;
  let code: string | undefined;
  try {
    body = await res.json();
    const openai = body as OpenAiEnvelope;
    const gateway = body as GatewayEnvelope;
    if (openai.error?.message) {
      message = openai.error.message;
      code = openai.error.code;
    } else if (gateway.message) {
      message = Array.isArray(gateway.message) ? gateway.message.join('; ') : gateway.message;
      code = gateway.code ?? gateway.errorCode ?? gateway.error;
    }
  } catch {
    // corpo não-JSON (ex.: HTML de proxy) — mantém o fallback HTTP <status>
  }
  return new AdaflowApiError(message, res.status, code, body, parseRetryAfterMs(res));
}
