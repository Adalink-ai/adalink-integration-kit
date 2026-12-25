import { AdaflowApiError } from '../errors.js';
import { sleep, type CallOptions, type HttpTransport, type RequestOptions } from '../http.js';
import { parseCapabilities, parseGeneration, parsePage, parsePresigned, parseUpload } from './media-parse.js';
import { downloadOutput, putBytes, withDeadline } from './media-storage.js';
import {
  AdaflowMediaError,
  MEDIA_FINAL_STATUSES,
  type CreatedMedia,
  type CreateImageParams,
  type CreateVideoParams,
  type DownloadedMedia,
  type DownloadMediaOptions,
  type FinishedMediaGeneration,
  type ListMediaQuery,
  type MediaApiErrorCode,
  type MediaCapabilities,
  type MediaGeneration,
  type MediaImageGeneration,
  type MediaPage,
  type MediaReference,
  type MediaType,
  type MediaUpload,
  type MediaVideoGeneration,
  type PresignedMediaUpload,
  type PresignMediaUploadParams,
  type UploadMediaReferenceParams,
  type WaitForMediaOptions,
} from './media-types.js';

const BASE = '/v1/integrated-apps/media';
/** Limite por imagem de referência. */
export const MAX_MEDIA_REFERENCE_BYTES = 10 * 1024 * 1024;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{8,200}$/;

const READ_RETRY: ReadonlySet<number> = new Set([429, 502, 503, 504]);
/** Só em chamada que pode ser repetida sem gerar nem cobrar de novo. */
const WRITE_RETRY: ReadonlySet<number> = new Set([429, 503]);
/** O primeiro pedido com esta chave ainda não entrou na fila. Os outros 409 são definitivos. */
const CREATE_RETRY_CODES: ReadonlySet<string> = new Set<MediaApiErrorCode>(['IDEMPOTENCY_KEY_IN_PROGRESS']);

const POLL = {
  image: { intervalMs: 3_000, maxIntervalMs: 15_000 },
  video: { intervalMs: 10_000, maxIntervalMs: 30_000 },
} as const;
const POLL_GROWTH = 1.5;
const POLL_CALL_TIMEOUT_MS = 30_000;
const WAIT_TIMEOUT_MS = 31 * 60_000;
const MAX_POLL_FAILURES = 10;

const UPLOAD_TIMEOUT_MS = 2 * 60_000;
const DOWNLOAD_TIMEOUT_MS = 5 * 60_000;
const MAX_OUTPUT_BYTES: Record<MediaType, number> = { image: 50 * 1024 * 1024, video: 300 * 1024 * 1024 };

/** A geração terminou, com ou sem resultado? */
export function isMediaFinished(generation: MediaGeneration): generation is FinishedMediaGeneration {
  return MEDIA_FINAL_STATUSES.some((status) => status === generation.status);
}

function invalidArgument(message: string): AdaflowMediaError {
  return new AdaflowMediaError('invalid_argument', message);
}

/** O id entra no caminho da URL, então só UUID passa. */
function checkId(id: string, name: string): string {
  if (!UUID.test(id)) throw invalidArgument(`${name} precisa ser um UUID.`);
  return id;
}

function checkIdempotencyKey(key: string): string {
  if (typeof key !== 'string' || !IDEMPOTENCY_KEY.test(key)) {
    throw invalidArgument('idempotencyKey é obrigatória: 8 a 200 caracteres entre letras, números e . _ : -');
  }
  return key;
}

function toReference(reference: MediaReference, field: string): MediaReference {
  const { uploadId, generationId } = reference;
  if (uploadId !== undefined && generationId === undefined) {
    return { uploadId: checkId(uploadId, `${field}.uploadId`) };
  }
  if (generationId !== undefined && uploadId === undefined) {
    return { generationId: checkId(generationId, `${field}.generationId`) };
  }
  throw invalidArgument(`${field} precisa ter uploadId ou generationId, e só um deles.`);
}

const toReferences = (references?: MediaReference[]) => references?.map((r) => toReference(r, 'referenceImages'));

function isTransient(err: unknown): boolean {
  if (err instanceof AdaflowApiError) return READ_RETRY.has(err.status);
  return err instanceof TypeError || (err instanceof DOMException && err.name === 'TimeoutError');
}

/** Sessão antiga: a mensagem do gateway não diz à pessoa o que fazer. */
function explainScope(err: unknown): unknown {
  if (!(err instanceof AdaflowApiError) || !err.isScopeError) return err;
  return new AdaflowApiError(
    'Esta sessão não tem o escopo media:own-app. A pessoa precisa sair e entrar de novo no app.',
    err.status,
    err.code,
    err.body,
  );
}

/**
 * Imagem e vídeo gerados pela Adaflow. Só no servidor do app, com a sessão
 * `sso-app` da pessoa (escopo `media:own-app`).
 *
 * O resultado é ilustração: mostre-o rotulado como feito por IA e nunca o use
 * como medição nem como prova.
 */
export class MediaResource {
  constructor(
    private readonly http: HttpTransport,
    /** fetch comum, sem credencial: envio e download falam com o armazenamento. */
    private readonly fetchImpl: typeof fetch,
    private readonly retryEnabled = true,
  ) {}

  /** Modelos disponíveis, o que cada um aceita e os limites. */
  async capabilities(options?: CallOptions): Promise<MediaCapabilities> {
    return parseCapabilities(await this.read('/capabilities', options));
  }

  /** Passo 1 do envio: endereço para o PUT. Não se repete sozinho. */
  async presignUpload(params: PresignMediaUploadParams, options?: CallOptions): Promise<PresignedMediaUpload> {
    const { fileName, contentType, size } = params;
    if (!Number.isInteger(size) || size <= 0 || size > MAX_MEDIA_REFERENCE_BYTES) {
      throw invalidArgument(`A imagem precisa ter de 1 a ${MAX_MEDIA_REFERENCE_BYTES} bytes.`);
    }
    return parsePresigned(
      await this.json('/uploads/presign', { ...options, method: 'POST', body: { fileName, contentType, size } }),
    );
  }

  /** Passo 3 do envio: a plataforma confere os bytes e libera o uso. */
  async confirmUpload(uploadId: string, options?: CallOptions): Promise<MediaUpload> {
    const path = `/uploads/${checkId(uploadId, 'uploadId')}/confirm`;
    return parseUpload(await this.json(path, { ...options, method: 'POST', retryStatuses: WRITE_RETRY }));
  }

  /** Envio completo da imagem de referência: endereço, PUT sem credencial e conferência. */
  async uploadReference(params: UploadMediaReferenceParams, options?: CallOptions): Promise<MediaUpload> {
    const { data, fileName, contentType } = params;
    const body = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    const size = body instanceof Blob ? body.size : body.byteLength;
    const target = await this.presignUpload({ fileName, contentType, size }, options);
    await withDeadline(
      options?.timeoutMs ?? UPLOAD_TIMEOUT_MS,
      options?.signal,
      () => new AdaflowMediaError('upload_failed', 'O envio da imagem passou do tempo limite.'),
      (signal) => putBytes(this.fetchImpl, target, body, signal, this.retryEnabled),
    );
    return this.confirmUpload(target.uploadId, options);
  }

  /** Pede uma imagem. Volta logo, ainda na fila: acompanhe com `get` ou `waitFor`. */
  async createImage(params: CreateImageParams, options?: CallOptions): Promise<CreatedMedia<MediaImageGeneration>> {
    const created = await this.create('/images', params.idempotencyKey, options, {
      prompt: params.prompt,
      negativePrompt: params.negativePrompt,
      referenceImages: toReferences(params.referenceImages),
      referenceMode: params.referenceMode,
      aspectRatio: params.aspectRatio,
      model: params.model,
      seed: params.seed,
      enhancePrompt: params.enhancePrompt,
      externalId: params.externalId,
    });
    if (created.type !== 'image') throw this.wrongType('image');
    return created;
  }

  /** Pede um vídeo de até 8 s. Volta logo, ainda na fila. */
  async createVideo(params: CreateVideoParams, options?: CallOptions): Promise<CreatedMedia<MediaVideoGeneration>> {
    const created = await this.create('/videos', params.idempotencyKey, options, {
      prompt: params.prompt,
      negativePrompt: params.negativePrompt,
      startFrame: params.startFrame && toReference(params.startFrame, 'startFrame'),
      endFrame: params.endFrame && toReference(params.endFrame, 'endFrame'),
      referenceImages: toReferences(params.referenceImages),
      aspectRatio: params.aspectRatio,
      durationSeconds: params.durationSeconds,
      resolution: params.resolution,
      generateAudio: params.generateAudio,
      model: params.model,
      seed: params.seed,
      enhancePrompt: params.enhancePrompt,
      externalId: params.externalId,
    });
    if (created.type !== 'video') throw this.wrongType('video');
    return created;
  }

  /**
   * Situação e resultado. Cada consulta traz uma `output.url` nova, válida por 1
   * hora. Funciona com a flag desligada, para o que já começou; `cancel` também.
   */
  async get(id: string, options?: CallOptions): Promise<MediaGeneration> {
    return parseGeneration(await this.read(`/generations/${checkId(id, 'id')}`, options));
  }

  /** Gerações deste app, da mais nova para a mais antiga. */
  async list(query: ListMediaQuery = {}, options?: CallOptions): Promise<MediaPage> {
    const { type, status, externalId, limit, cursor } = query;
    return parsePage(await this.read('/generations', { ...options, query: { type, status, externalId, limit, cursor } }));
  }

  /**
   * Cancela. `409 GENERATION_NOT_CANCELABLE`: já terminou, ou é imagem em
   * geração. Cancelar de novo devolve a mesma geração.
   */
  async cancel(id: string, options?: CallOptions): Promise<MediaGeneration> {
    const path = `/generations/${checkId(id, 'id')}/cancel`;
    return parseGeneration(await this.json(path, { ...options, method: 'POST', retryStatuses: WRITE_RETRY }));
  }

  /**
   * Consulta até a geração terminar, com espera crescente. Devolve qualquer
   * situação final: confira `status` antes de usar `output`. Não espera
   * `charged`, que pode mudar depois. Desistir da espera (prazo ou `signal`) não
   * cancela a geração.
   */
  async waitFor(id: string, options: WaitForMediaOptions = {}): Promise<FinishedMediaGeneration> {
    const { intervalMs, maxIntervalMs, waitTimeoutMs = WAIT_TIMEOUT_MS, signal, timeoutMs } = options;
    checkId(id, 'id');
    return withDeadline(
      waitTimeoutMs,
      signal,
      () => new AdaflowMediaError('wait_timeout', `A geração ${id} não terminou em ${waitTimeoutMs} ms.`),
      async (deadline) => {
        let type: MediaType = 'image';
        let failures = 0;
        for (let round = 0; ; round++) {
          let retryAfterMs = 0;
          try {
            const generation = await this.get(id, { signal: deadline, timeoutMs: timeoutMs ?? POLL_CALL_TIMEOUT_MS });
            if (isMediaFinished(generation)) return generation;
            type = generation.type;
            failures = 0;
          } catch (err) {
            deadline.throwIfAborted();
            // Falha passageira não perde uma geração que segue em andamento.
            if (!isTransient(err) || ++failures >= MAX_POLL_FAILURES) throw err;
            if (err instanceof AdaflowApiError) retryAfterMs = Math.min(err.retryAfterMs ?? 0, waitTimeoutMs);
          }
          const wait = (intervalMs ?? POLL[type].intervalMs) * POLL_GROWTH ** round;
          await sleep(Math.max(Math.min(wait, maxIntervalMs ?? POLL[type].maxIntervalMs), retryAfterMs), deadline);
        }
      },
    );
  }

  /**
   * Baixa o arquivo pronto, para guardar no armazenamento do app. Recebe o id,
   * nunca uma URL: o endereço vem sempre novo da plataforma.
   */
  async download(id: string, options: DownloadMediaOptions = {}): Promise<DownloadedMedia> {
    const generation = await this.get(id, { signal: options.signal, timeoutMs: options.timeoutMs });
    const { output, type } = generation;
    if (!output) {
      throw new AdaflowMediaError('output_unavailable', `A geração ${id} não tem arquivo (situação: ${generation.status}).`);
    }
    const file = await withDeadline(
      options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS,
      options.signal,
      () => new AdaflowMediaError('download_failed', 'O download do arquivo gerado passou do tempo limite.'),
      (signal) => downloadOutput(this.fetchImpl, output, type, options.maxBytes ?? MAX_OUTPUT_BYTES[type], signal),
    );
    return { ...file, generation };
  }

  private async create(
    path: string,
    idempotencyKey: string,
    options: CallOptions | undefined,
    body: Record<string, unknown>,
  ): Promise<CreatedMedia> {
    const res = await this.send(path, {
      ...options,
      method: 'POST',
      headers: { 'idempotency-key': checkIdempotencyKey(idempotencyKey) },
      body,
      retryStatuses: WRITE_RETRY,
      retryCodes: CREATE_RETRY_CODES,
    });
    const replayed = res.headers.get('idempotency-replayed') === 'true';
    return { ...parseGeneration(await this.parseJson(res)), replayed };
  }

  private wrongType(expected: MediaType): AdaflowMediaError {
    return new AdaflowMediaError('invalid_response', `Resposta fora do contrato de mídia: geração.type deveria ser ${expected}.`);
  }

  private read(path: string, options?: RequestOptions): Promise<unknown> {
    return this.json(path, { ...options, retryStatuses: READ_RETRY });
  }

  private async json(path: string, options: RequestOptions): Promise<unknown> {
    return this.parseJson(await this.send(path, options));
  }

  private async parseJson(res: Response): Promise<unknown> {
    try {
      return await res.json();
    } catch (err) {
      if (!(err instanceof SyntaxError)) throw err;
      throw new AdaflowMediaError('invalid_response', 'Resposta fora do contrato de mídia: o corpo não é JSON.');
    }
  }

  private async send(path: string, options: RequestOptions): Promise<Response> {
    if (typeof window !== 'undefined' && typeof document !== 'undefined') {
      throw new AdaflowMediaError('server_only', 'client.media só funciona no servidor do app, nunca no navegador.');
    }
    if (this.http.credential === 'appToken') {
      throw new AdaflowMediaError(
        'user_session_required',
        'client.media exige o jwt da pessoa logada (sessão sso-app). App token não é aceito nestas rotas.',
      );
    }
    try {
      return await this.http.request(`${BASE}${path}`, options);
    } catch (err) {
      throw explainScope(err);
    }
  }
}
