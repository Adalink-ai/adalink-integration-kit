import {
  AdaflowMediaError,
  MEDIA_ERROR_CODES,
  MEDIA_FINAL_STATUSES,
  MEDIA_PENDING_STATUSES,
  type MediaCapabilities,
  type MediaGeneration,
  type MediaGenerationError,
  type MediaOutput,
  type MediaPage,
  type MediaUpload,
  type PresignedMediaUpload,
} from './media-types.js';

/**
 * Validação das respostas de mídia. A mensagem diz o campo e o esperado, nunca
 * o valor recebido: há URL assinada no meio.
 */

type Json = Record<string, unknown>;
type Reader<T> = (value: unknown, path: string) => T;

const STATUSES = [...MEDIA_PENDING_STATUSES, ...MEDIA_FINAL_STATUSES];

function invalid(path: string, expected: string): never {
  throw new AdaflowMediaError('invalid_response', `Resposta fora do contrato de mídia: ${path} deveria ser ${expected}.`);
}

const object: Reader<Json> = (value, path) =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : invalid(path, 'objeto');
const string: Reader<string> = (value, path) =>
  typeof value === 'string' && value !== '' ? value : invalid(path, 'texto');
const number: Reader<number> = (value, path) =>
  typeof value === 'number' && Number.isFinite(value) ? value : invalid(path, 'número');
const boolean: Reader<boolean> = (value, path) =>
  typeof value === 'boolean' ? value : invalid(path, 'verdadeiro ou falso');
const date: Reader<string> = (value, path) =>
  Number.isNaN(Date.parse(string(value, path))) ? invalid(path, 'data') : (value as string);

const nullable =
  <T>(read: Reader<T>): Reader<T | null> =>
  (value, path) =>
    value === null || value === undefined ? null : read(value, path);
/** Texto que a plataforma manda vazio quando não há valor. */
const optionalText: Reader<string | null> = (value, path) => (value === '' ? null : nullable(string)(value, path));
const list =
  <T>(read: Reader<T>): Reader<T[]> =>
  (value, path) =>
    Array.isArray(value) ? value.map((item, i) => read(item, `${path}[${i}]`)) : invalid(path, 'lista');
const oneOf =
  <T extends string>(options: readonly T[]): Reader<T> =>
  (value, path) =>
    options.find((option) => option === value) ?? invalid(path, options.join(', '));

/** Lê os campos de um objeto, cada um com o próprio leitor. */
function fields<T>(readers: { [K in keyof T]: Reader<T[K]> }): Reader<T> {
  return (value, path) => {
    const source = object(value, path);
    const result = {} as T;
    for (const key of Object.keys(readers) as Array<keyof T & string>) {
      result[key] = readers[key](source[key], `${path}.${key}`);
    }
    return result;
  };
}

const readOutput = fields<MediaOutput>({
  url: string,
  urlExpiresAt: date,
  contentType: string,
  width: nullable(number),
  height: nullable(number),
  durationSeconds: nullable(number),
});

const readError = fields<MediaGenerationError>({
  // Código novo da plataforma não pode esconder do app que a geração falhou.
  code: (value, path) => MEDIA_ERROR_CODES.find((code) => code === string(value, path)) ?? 'GENERATION_FAILED',
  message: string,
  retryable: boolean,
});

const readBase = fields<Omit<MediaGeneration, 'type' | 'parameters'>>({
  id: string,
  status: oneOf(STATUSES),
  externalId: optionalText,
  model: string,
  output: nullable(readOutput),
  error: nullable(readError),
  charged: boolean,
  createdAt: date,
  startedAt: nullable(date),
  completedAt: nullable(date),
  expiresAt: date,
});

const readImageParameters = fields<Extract<MediaGeneration, { type: 'image' }>['parameters']>({
  aspectRatio: nullable(string),
  referenceMode: nullable(oneOf(['guide', 'preserve'])),
});

const readVideoParameters = fields<Extract<MediaGeneration, { type: 'video' }>['parameters']>({
  aspectRatio: nullable(string),
  durationSeconds: nullable(number),
  resolution: nullable(string),
  generateAudio: nullable(boolean),
  seed: nullable(number),
});

export const parseGeneration = (value: unknown, path = 'geração'): MediaGeneration => {
  const base = readBase(value, path);
  const { type, parameters } = object(value, path);
  return oneOf(['image', 'video'])(type, `${path}.type`) === 'image'
    ? { ...base, type: 'image', parameters: readImageParameters(parameters, `${path}.parameters`) }
    : { ...base, type: 'video', parameters: readVideoParameters(parameters, `${path}.parameters`) };
};

export const parsePage = (value: unknown): MediaPage =>
  fields<MediaPage>({ items: list(parseGeneration), nextCursor: nullable(string) })(value, 'lista');

export const parseUpload = (value: unknown): MediaUpload =>
  fields<MediaUpload>({ uploadId: string, contentType: string, size: number, width: number, height: number })(
    value,
    'envio',
  );

const readUploadHeaders: Reader<Record<string, string>> = (value, path) =>
  Object.fromEntries(
    Object.entries(object(value, path)).map(([name, content]) => {
      if (/^(authorization|cookie|x-ada-token)$/i.test(name)) return invalid(path, 'cabeçalhos sem credencial');
      return [name, string(content, `${path}.${name}`)];
    }),
  );

export const parsePresigned = (value: unknown): PresignedMediaUpload =>
  fields<PresignedMediaUpload>({
    uploadId: string,
    uploadUrl: (url, path) => (isHttps(string(url, path)) ? (url as string) : invalid(path, 'endereço https')),
    method: oneOf(['PUT']),
    headers: readUploadHeaders,
    expiresInSeconds: number,
  })(value, 'envio');

export const parseCapabilities = (value: unknown): MediaCapabilities =>
  fields<MediaCapabilities>({
    image: fields<MediaCapabilities['image']>({
      enabled: boolean,
      defaultModel: optionalText,
      models: list(
        fields<MediaCapabilities['image']['models'][number]>({
          id: string,
          name: string,
          aspectRatios: list(string),
          maxReferenceImages: number,
          referenceModes: list(string),
          geometryFidelity: string,
          seed: boolean,
        }),
      ),
    }),
    video: fields<MediaCapabilities['video']>({
      enabled: boolean,
      defaultModel: optionalText,
      models: list(
        fields<MediaCapabilities['video']['models'][number]>({
          id: string,
          name: string,
          aspectRatios: list(string),
          durationsSeconds: list(number),
          defaultDurationSeconds: number,
          resolutions: list(string),
          defaultResolution: optionalText,
          startFrame: boolean,
          endFrame: boolean,
          maxReferenceImages: number,
          referenceDurationsSeconds: list(number),
          audio: boolean,
          seed: boolean,
        }),
      ),
    }),
    limits: fields<MediaCapabilities['limits']>({
      promptMaxLength: number,
      negativePromptMaxLength: number,
      externalIdMaxLength: number,
      referenceMaxBytes: number,
      referenceContentTypes: list(string),
      maxActivePerUser: number,
      maxActivePerApp: number,
      generationTimeoutSeconds: number,
      outputUrlTtlSeconds: number,
    }),
  })(value, 'capacidades');

export function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}
