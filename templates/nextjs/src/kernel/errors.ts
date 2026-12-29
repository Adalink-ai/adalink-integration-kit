/** Código estável: a tela decide por ele, nunca pela mensagem. */
const ERRORS = {
  UNAUTHENTICATED: { status: 401, userMessage: "Entre com o Adaflow para continuar." },
  SESSION_UNAVAILABLE: {
    status: 503,
    userMessage: "O Adaflow não respondeu agora. Sua sessão continua ativa. Tente de novo em instantes.",
  },
  ORGANIZATION_REQUIRED: { status: 403, userMessage: "Escolha uma organização no Adaflow e entre de novo." },
  ORGANIZATION_NOT_ENABLED: { status: 403, userMessage: "Sua organização ainda não foi habilitada neste app." },
  ACCESS_REVOKED: { status: 403, userMessage: "Seu acesso a este app foi encerrado." },
  FORBIDDEN: { status: 403, userMessage: "Você não tem permissão para fazer isso." },
  ORIGIN_REJECTED: { status: 403, userMessage: "O pedido não veio deste app. Recarregue a página." },
  INVALID_INPUT: { status: 400, userMessage: "Confira os dados e tente de novo." },
  INTERNAL: { status: 500, userMessage: "Algo falhou do nosso lado. Tente de novo." },
} as const;

export type ErrorCode = keyof typeof ERRORS;

export class AppError extends Error {
  readonly code: ErrorCode;

  /** `message` é para o log, no formato "Expected X, got Y", sem dado pessoal. */
  constructor(code: ErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
  }

  get status(): number {
    return ERRORS[this.code].status;
  }

  get userMessage(): string {
    return ERRORS[this.code].userMessage;
  }
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && Object.hasOwn(ERRORS, value);
}

export function userMessageOf(code: ErrorCode): string {
  return ERRORS[code].userMessage;
}

/** Campos seguros para o log. A mensagem de erro de terceiros fica de fora: pode citar valor de coluna ou URL. */
export function errorFields(error: unknown): Record<string, unknown> {
  if (error instanceof AppError) return { errorCode: error.code, errorMessage: error.message };
  if (!(error instanceof Error)) return { errorName: typeof error };
  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
  return { errorName: error.name, errorCode: code, stack: error.stack?.split("\n").filter(isFrame).join("\n") };
}

const isFrame = (line: string): boolean => line.trimStart().startsWith("at ");
