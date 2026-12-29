import type { CallOptions, HttpTransport } from '../http.js';

/**
 * O que a plataforma oferece ao próprio app integrado (seção 6 do guia).
 * Use só no servidor do app: `notify` pede app token, e os demais métodos, a
 * sessão `sso-app` da pessoa.
 */

export interface CurrentApp {
  organizationId: string;
  /** Origem gravada na sessão no handoff. */
  origin: string;
  enabled: boolean;
  /** `ORGANIZATION`: todos; `RESTRICTED`: times ou pessoas; `NONE`: não habilitado. */
  availability: 'ORGANIZATION' | 'RESTRICTED' | 'NONE';
  canUse: boolean;
  /** Da pessoa logada, e só com o app habilitado. */
  canAdminister: boolean;
  /** Vale mesmo com o app ainda não habilitado (tela de primeiro acesso). */
  isOrganizationAdmin: boolean;
  app: { id: string; slug: string; name: string } | null;
}

export interface SyncSpecialistParams {
  name: string;
  description: string;
  /** Até 60.000 caracteres. */
  instructions: string;
  /** Omitido não muda o que está gravado; na criação vale `adalink/auto`. */
  model?: string;
  ragEnabled?: boolean;
  /**
   * Lista completa das ferramentas que o especialista pode usar: `[]` é
   * nenhuma, `null` volta ao padrão (todas) e omitir não muda nada. Declare só
   * o que o app usa: a descrição de cada uma vai em toda chamada e é cobrada.
   */
  tools?: string[] | null;
  /** Só depois de a pessoa confirmar: sobrescreve o que foi editado na tela. */
  replace?: boolean;
}

export interface SyncedSpecialist {
  id: string;
  key: string;
  /** `unchanged`: nada foi gravado, então pode chamar a cada publicação. */
  outcome: 'created' | 'updated' | 'unchanged';
  changedFields: string[];
  /** Ausente em plataforma que ainda não conhece o campo. */
  tools?: string[] | null;
  visibility: string;
  status: string;
}

export type NotificationChannel = 'in_app' | 'email';

export interface NotifyParams {
  /** 1 a 25 ids de usuário (nunca e-mail). */
  recipients: string[];
  /** Até 150 caracteres, sem endereço de site. */
  subject: string;
  /** Até 5.000 caracteres, texto simples, sem endereço de site. */
  text: string;
  /** `https` em `*.adalink.app`. */
  link?: string;
  /** Padrão: os dois. */
  channels?: NotificationChannel[];
  /**
   * 8 a 128 caracteres (`A-Z a-z 0-9 . _ : -`). Derive do fato avisado, não de
   * um valor novo a cada tentativa: é o que impede o aviso repetido.
   */
  idempotencyKey: string;
}

export interface NotifiedRecipient {
  userId: string;
  status: 'sent' | 'partial' | 'skipped' | 'rejected' | 'failed';
  reason: string | null;
  /** Repita a MESMA chamada com a MESMA chave: só o que falhou é reenviado. */
  retryable: boolean;
  channels: Array<{ channel: NotificationChannel; status: string; reason: string | null; retryable: boolean }>;
}

export interface NotifyResult {
  id: string;
  replayed: boolean;
  summary: { sent: number; partial: number; skipped: number; rejected: number; failed: number };
  recipients: NotifiedRecipient[];
}

export class AppResource {
  constructor(private readonly http: HttpTransport) {}

  /**
   * Este app está habilitado na organização, e a pessoa o administra?
   * Um 503 não quer dizer "não habilitado": tente de novo.
   */
  async current(options?: CallOptions): Promise<CurrentApp> {
    return this.http.requestJson<CurrentApp>('/v1/integrated-apps/current', options);
  }

  /**
   * Cria ou atualiza o especialista do app, com as instruções versionadas no
   * repositório. Chame na sessão de um administrador. `409` com código
   * `INTEGRATED_APP_SPECIALIST_EDITED` ou `_DELETED` pede confirmação da pessoa
   * antes de repetir com `replace`.
   */
  async syncSpecialist(key: string, params: SyncSpecialistParams, options?: CallOptions): Promise<SyncedSpecialist> {
    return this.http.requestJson<SyncedSpecialist>(`/v1/integrated-apps/specialists/${encodeURIComponent(key)}`, {
      ...options,
      method: 'PUT',
      body: params,
    });
  }

  /**
   * Avisa pessoas da organização pelo sino e por e-mail, inclusive sem ninguém
   * logado. Falha de parte das pessoas não lança: leia `recipients`.
   */
  async notify(params: NotifyParams, options?: CallOptions): Promise<NotifyResult> {
    const { idempotencyKey, ...body } = params;
    return this.http.requestJson<NotifyResult>('/v1/app-notifications', {
      ...options,
      method: 'POST',
      headers: { 'idempotency-key': idempotencyKey },
      body,
    });
  }
}
