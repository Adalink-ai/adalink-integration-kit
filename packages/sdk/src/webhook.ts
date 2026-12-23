/**
 * Conferência do webhook da organização (saída de pessoa e troca de papel).
 *
 * O Adaflow assina o corpo CRU com o segredo do cadastro. Leia o corpo com
 * `await request.text()` antes de qualquer parse: reserializar o JSON muda os
 * bytes e invalida a assinatura.
 *
 * A entrega é "ao menos uma vez" e fora de ordem: guarde `event.id` com índice
 * único, descarte a repetição e compare `occurredAt`.
 */

interface WebhookEventBase<Type extends string, Data> {
  /** Id do evento: chave de idempotência. */
  id: string;
  type: Type;
  occurredAt: string;
  data: Data;
}

export type MemberRemovedEvent = WebhookEventBase<
  'organization.member.removed',
  { organizationId: string; userId: string; previousRole?: string; reason?: 'removed' | 'transferred' }
>;

export type MemberRoleChangedEvent = WebhookEventBase<
  'organization.member.role.changed',
  { organizationId: string; userId: string; previousRole?: string; role: string }
>;

export type AdaflowWebhookEvent = MemberRemovedEvent | MemberRoleChangedEvent;

export type AdaflowWebhookErrorCode = 'missing_signature' | 'invalid_signature' | 'malformed' | 'unknown_type';

/** Entrega recusada. Responda 401 para assinatura e 400 para o resto. */
export class AdaflowWebhookError extends Error {
  readonly code: AdaflowWebhookErrorCode;

  constructor(code: AdaflowWebhookErrorCode, message: string) {
    super(message);
    this.name = 'AdaflowWebhookError';
    this.code = code;
  }

  /** Status HTTP sugerido para a resposta. */
  get status(): 400 | 401 {
    return this.code === 'missing_signature' || this.code === 'invalid_signature' ? 401 : 400;
  }
}

export interface VerifyWebhookInput {
  /** Corpo cru, como chegou. */
  rawBody: string | Uint8Array;
  /** Valor do header `X-Adalink-Signature`. */
  signature: string | null | undefined;
  /** Segredo `whsec_...` devolvido no cadastro; lista durante a troca de segredo. */
  secret: string | string[];
}

const SIGNATURE_PATTERN = /^sha256=([0-9a-f]{64})$/i;
const KNOWN_TYPES = new Set<string>(['organization.member.removed', 'organization.member.role.changed']);

const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

function parseEvent(bytes: Uint8Array): AdaflowWebhookEvent {
  let event: Partial<Record<'id' | 'type' | 'occurredAt', unknown>> & { data?: Record<string, unknown> | null };
  try {
    event = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new AdaflowWebhookError('malformed', 'Corpo do webhook não é JSON.');
  }
  if (!event || !isText(event.id) || !isText(event.type) || !isText(event.occurredAt)) {
    throw new AdaflowWebhookError('malformed', 'Webhook sem id, type ou occurredAt.');
  }
  if (!KNOWN_TYPES.has(event.type)) {
    throw new AdaflowWebhookError('unknown_type', `Tipo de webhook desconhecido: ${event.type}.`);
  }
  const { data } = event;
  if (
    !data ||
    !isText(data.organizationId) ||
    !isText(data.userId) ||
    (event.type === 'organization.member.role.changed' && !isText(data.role))
  ) {
    throw new AdaflowWebhookError('malformed', 'Webhook sem os dados da pessoa.');
  }
  return event as AdaflowWebhookEvent;
}

/** Confere a assinatura e devolve o evento tipado; lança `AdaflowWebhookError`. */
export async function verifyWebhook(input: VerifyWebhookInput): Promise<AdaflowWebhookEvent> {
  const secrets = [input.secret].flat();
  if (secrets.length === 0 || secrets.some((secret) => !isText(secret))) {
    throw new Error('verifyWebhook: informe o segredo do webhook.');
  }
  if (!input.signature) throw new AdaflowWebhookError('missing_signature', 'Webhook sem assinatura.');
  const hex = SIGNATURE_PATTERN.exec(input.signature)?.[1];
  if (!hex) throw new AdaflowWebhookError('invalid_signature', 'Assinatura do webhook inválida.');

  const signature = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  const encoder = new TextEncoder();
  const body = typeof input.rawBody === 'string' ? encoder.encode(input.rawBody) : new Uint8Array(input.rawBody);
  for (const secret of secrets) {
    const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'verify',
    ]);
    // `subtle.verify` compara em tempo constante.
    if (await crypto.subtle.verify('HMAC', key, signature, body)) return parseEvent(body);
  }
  throw new AdaflowWebhookError('invalid_signature', 'Assinatura do webhook inválida.');
}
