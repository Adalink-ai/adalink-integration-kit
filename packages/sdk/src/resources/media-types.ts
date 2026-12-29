import type { CallOptions } from '../http.js';

export type MediaType = 'image' | 'video';

export const MEDIA_PENDING_STATUSES = ['queued', 'processing'] as const;
export const MEDIA_FINAL_STATUSES = ['completed', 'failed', 'rejected', 'insufficient_credits', 'canceled'] as const;
export const MEDIA_ERROR_CODES = [
  'CONTENT_REJECTED',
  'INSUFFICIENT_CREDITS',
  'GENERATION_TIMEOUT',
  'REFERENCE_UNAVAILABLE',
  'PROVIDER_UNAVAILABLE',
  'GENERATION_FAILED',
] as const;

export type MediaPendingStatus = (typeof MEDIA_PENDING_STATUSES)[number];
/** Só `completed` tem resultado, e só ele é cobrado. */
export type MediaFinalStatus = (typeof MEDIA_FINAL_STATUSES)[number];
export type MediaStatus = MediaPendingStatus | MediaFinalStatus;
export type MediaGenerationErrorCode = (typeof MEDIA_ERROR_CODES)[number];

/**
 * `code` do `AdaflowApiError` nas rotas de mídia. Outros 400, 403, 429 e 503
 * podem vir sem código próprio: o 403 sem código é flag desligada ou falta de
 * permissão da pessoa na Adaflow, e a mensagem não serve para distinguir.
 */
export type MediaApiErrorCode =
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'INSUFFICIENT_CREDITS'
  | 'INTEGRATED_APP_IDENTITY_REQUIRED'
  | 'SCOPE_REQUIRED'
  | 'MODULE_NOT_ENABLED'
  | 'DLP_BLOCKED'
  | 'MEDIA_GENERATION_NOT_FOUND'
  | 'MEDIA_UPLOAD_NOT_FOUND'
  | 'IDEMPOTENCY_KEY_CONFLICT'
  /** 409 que pode ser repetido, com a MESMA chave. O SDK já repete ao criar. */
  | 'IDEMPOTENCY_KEY_IN_PROGRESS'
  | 'GENERATION_NOT_CANCELABLE'
  | 'MEDIA_UPLOAD_INVALID'
  | 'REFERENCE_INVALID'
  | 'MODEL_NOT_AVAILABLE'
  | 'UNSUPPORTED_PARAMETER'
  | 'TOO_MANY_ACTIVE_GENERATIONS'
  | 'MEDIA_UNAVAILABLE';

export type MediaReferenceMode = 'guide' | 'preserve';
export type MediaReferenceContentType = 'image/png' | 'image/jpeg' | 'image/webp';
export type MediaImageAspectRatio =
  | '1:1'
  | '3:2'
  | '2:3'
  | '4:3'
  | '3:4'
  | '5:4'
  | '4:5'
  | '16:9'
  | '9:16'
  | '21:9';
export type MediaVideoAspectRatio = '16:9' | '9:16';
export type MediaVideoDuration = 4 | 6 | 8;
export type MediaVideoResolution = '720p' | '1080p';

/** Imagem de referência: enviada pelo app ou já gerada por ele. URL não é aceita. */
export type MediaReference =
  | { uploadId: string; generationId?: undefined }
  | { generationId: string; uploadId?: undefined };

interface CreateMediaParams {
  /**
   * Obrigatória: 8 a 200 caracteres (`A-Z a-z 0-9 . _ : -`). Grave-a com o
   * pedido ANTES de chamar e repita a mesma ao tentar de novo: é o que impede
   * gerar e cobrar duas vezes. Geração nova pede chave nova.
   */
  idempotencyKey: string;
  /** 1 a 4000 caracteres. */
  prompt: string;
  /** Até 1000 caracteres. */
  negativePrompt?: string;
  /** Id vindo de `capabilities`. Omitido, vale o padrão da plataforma. */
  model?: string;
  /** `true` deixa a plataforma reescrever o prompt. Padrão: `false`. */
  enhancePrompt?: boolean;
  /** 1 a 200 caracteres; vazio é recusado com 400. Volta na resposta e filtra a lista. */
  externalId?: string;
}

export interface CreateImageParams extends CreateMediaParams {
  /** Até 4. */
  referenceImages?: MediaReference[];
  /** `preserve` exige referência, e a fidelidade é de melhor esforço, nunca garantida. */
  referenceMode?: MediaReferenceMode;
  aspectRatio?: MediaImageAspectRatio;
  /** Hoje nenhum modelo de imagem aceita: responde 422. */
  seed?: number;
}

export interface CreateVideoParams extends CreateMediaParams {
  startFrame?: MediaReference;
  /** Exige `startFrame`. */
  endFrame?: MediaReference;
  /** Até 3, só em modelo que aceita, e sem `startFrame` nem `endFrame`. */
  referenceImages?: MediaReference[];
  aspectRatio?: MediaVideoAspectRatio;
  /** Padrão: 8. */
  durationSeconds?: MediaVideoDuration;
  /** Padrão: `720p`. */
  resolution?: MediaVideoResolution;
  /** Padrão: `false`. */
  generateAudio?: boolean;
  /** 0 a 4294967295. */
  seed?: number;
}

export interface MediaOutput {
  /** Vale 1 hora e dá acesso ao arquivo: não registre em log. Use `download` para copiá-lo. */
  url: string;
  urlExpiresAt: string;
  contentType: string;
  /** Pode vir `null` em vídeo. */
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

export interface MediaGenerationError {
  /** Código que este SDK ainda não conhece chega como `GENERATION_FAILED`. */
  code: MediaGenerationErrorCode;
  /** Em pt-BR, pronta para a tela. */
  message: string;
  /** `true`: vale criar outra geração, com OUTRA `idempotencyKey`. */
  retryable: boolean;
}

interface MediaGenerationBase {
  id: string;
  status: MediaStatus;
  externalId: string | null;
  model: string;
  /** `null` até concluir, e também se o arquivo foi apagado no Adaflow. */
  output: MediaOutput | null;
  error: MediaGenerationError | null;
  /**
   * A cobrança já foi registrada? Em `completed` pode vir `false` e virar `true`
   * depois: não espere por ele nem conclua, pelo `false`, que foi de graça.
   */
  charged: boolean;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  /** Depois deste prazo a plataforma encerra como `GENERATION_TIMEOUT`. */
  expiresAt: string;
}

export interface MediaImageGeneration extends MediaGenerationBase {
  type: 'image';
  parameters: { aspectRatio: string | null; referenceMode: MediaReferenceMode | null };
}

export interface MediaVideoGeneration extends MediaGenerationBase {
  type: 'video';
  parameters: {
    aspectRatio: string | null;
    durationSeconds: number | null;
    resolution: string | null;
    generateAudio: boolean | null;
    seed: number | null;
  };
}

export type MediaGeneration = MediaImageGeneration | MediaVideoGeneration;
export type FinishedMediaGeneration = MediaGeneration & { status: MediaFinalStatus };

/** Resposta da criação. `replayed`: a chave já tinha sido usada, e nada novo foi criado. */
export type CreatedMedia<T extends MediaGeneration = MediaGeneration> = T & { replayed: boolean };

export interface MediaImageModel {
  id: string;
  name: string;
  aspectRatios: string[];
  maxReferenceImages: number;
  referenceModes: string[];
  /** `best_effort`: a imagem pode não respeitar a geometria da referência. */
  geometryFidelity: string;
  seed: boolean;
}

export interface MediaVideoModel {
  id: string;
  name: string;
  aspectRatios: string[];
  durationsSeconds: number[];
  defaultDurationSeconds: number;
  resolutions: string[];
  /** `null` em modelo sem escolha de resolução. */
  defaultResolution: string | null;
  startFrame: boolean;
  endFrame: boolean;
  maxReferenceImages: number;
  referenceDurationsSeconds: number[];
  audio: boolean;
  seed: boolean;
}

export interface MediaCapabilities {
  image: { enabled: boolean; defaultModel: string | null; models: MediaImageModel[] };
  video: { enabled: boolean; defaultModel: string | null; models: MediaVideoModel[] };
  limits: {
    promptMaxLength: number;
    negativePromptMaxLength: number;
    externalIdMaxLength: number;
    referenceMaxBytes: number;
    referenceContentTypes: string[];
    maxActivePerUser: number;
    maxActivePerApp: number;
    generationTimeoutSeconds: number;
    outputUrlTtlSeconds: number;
  };
}

export interface PresignMediaUploadParams {
  fileName: string;
  contentType: MediaReferenceContentType;
  /** Em bytes, até 10 MB. */
  size: number;
}

export interface PresignedMediaUpload {
  uploadId: string;
  /** Dá permissão de escrita: não registre em log. */
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  expiresInSeconds: number;
}

export interface UploadMediaReferenceParams {
  fileName: string;
  contentType: MediaReferenceContentType;
  data: Blob | ArrayBuffer | Uint8Array;
}

/** Imagem conferida, pronta para `referenceImages`, `startFrame` e `endFrame`. */
export interface MediaUpload {
  uploadId: string;
  /** Lido dos bytes pela plataforma, não o declarado. */
  contentType: string;
  size: number;
  width: number;
  height: number;
}

export interface ListMediaQuery {
  type?: MediaType;
  status?: MediaStatus;
  externalId?: string;
  /** 1 a 50. Padrão: 20. */
  limit?: number;
  cursor?: string;
}

export interface MediaPage {
  /** Da mais nova para a mais antiga. */
  items: MediaGeneration[];
  /** `null` na última página. */
  nextCursor: string | null;
}

export interface WaitForMediaOptions extends CallOptions {
  /** Primeira espera. Padrão: 3 s na imagem e 10 s no vídeo. */
  intervalMs?: number;
  /** Teto da espera crescente. Padrão: 15 s na imagem e 30 s no vídeo. */
  maxIntervalMs?: number;
  /** Limite total. Padrão: 31 min, um a mais que o prazo da plataforma. */
  waitTimeoutMs?: number;
}

export interface DownloadMediaOptions extends CallOptions {
  /** Padrão: 50 MB na imagem e 300 MB no vídeo. O arquivo fica em memória. */
  maxBytes?: number;
}

export interface DownloadedMedia {
  data: Uint8Array;
  /** Declarado pela plataforma e conferido pelos bytes. */
  contentType: string;
  generation: MediaGeneration;
}

export type AdaflowMediaErrorCode =
  | 'server_only'
  | 'user_session_required'
  | 'invalid_argument'
  | 'invalid_response'
  | 'wait_timeout'
  | 'upload_failed'
  | 'output_unavailable'
  | 'output_too_large'
  | 'output_type_mismatch'
  | 'download_failed';

/** Falha detectada pelo SDK. Recusa da plataforma continua em `AdaflowApiError`. */
export class AdaflowMediaError extends Error {
  readonly code: AdaflowMediaErrorCode;
  /** Status HTTP do armazenamento, quando a falha foi nele. */
  readonly status?: number;

  constructor(code: AdaflowMediaErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'AdaflowMediaError';
    this.code = code;
    this.status = status;
  }
}
