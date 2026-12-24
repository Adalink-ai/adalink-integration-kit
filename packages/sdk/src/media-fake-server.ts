import { vi } from 'vitest';

/** Servidor falso do contrato de mídia (gateway e armazenamento), só para teste. */

export const GATEWAY = 'https://gw.example.com';
export const STORAGE = 'https://storage.example.com';
export const TOKEN = 'token-secreto-da-pessoa';
export const GENERATION_ID = '0198c9a1-7b6e-7c3a-9f2d-1a2b3c4d5e6f';
export const UPLOAD_ID = '0198c9a1-7b6e-7c3a-9f2d-000000000001';
export const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

export type Reply = Response | Error | ((init: RequestInit) => Response | Promise<Response>);

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const refusal = (status: number, code?: string, headers: Record<string, string> = {}, extra: object = {}) =>
  json({ statusCode: status, ...(code ? { code } : {}), message: `recusado ${code ?? status}`, severity: 'warning', ...extra }, status, headers);

export const output = {
  url: `${STORAGE}/saida.png?assinatura=segredo`,
  urlExpiresAt: '2026-12-24T18:00:00.000Z',
  contentType: 'image/png',
  width: 1376,
  height: 768,
  durationSeconds: null as number | null,
};

export const generation = (overrides: object = {}) => ({
  id: GENERATION_ID,
  type: 'image',
  status: 'queued',
  externalId: 'obra-123/vista-frontal',
  model: 'google/gemini-3-pro-image',
  parameters: { aspectRatio: '16:9', referenceMode: 'preserve' },
  output: null as object | null,
  error: null as object | null,
  charged: false,
  createdAt: '2026-12-24T17:00:00.000Z',
  startedAt: null,
  completedAt: null,
  expiresAt: '2026-12-24T17:30:00.000Z',
  ...overrides,
});

export const completed = (overrides: object = {}) =>
  generation({ status: 'completed', charged: true, output, ...overrides });

export const video = (overrides: object = {}) =>
  generation({
    type: 'video',
    model: 'google/veo-3.1',
    parameters: { aspectRatio: '16:9', durationSeconds: 8, resolution: '1080p', generateAudio: false, seed: null },
    ...overrides,
  });

export const presigned = (overrides: object = {}) => ({
  uploadId: UPLOAD_ID,
  uploadUrl: `${STORAGE}/entrada?assinatura=segredo`,
  method: 'PUT',
  headers: { 'Content-Type': 'image/png' },
  expiresInSeconds: 900,
  ...overrides,
});

export const confirmed = { uploadId: UPLOAD_ID, contentType: 'image/png', size: 11, width: 1920, height: 1080 };

export const capabilities = {
  image: {
    enabled: true,
    defaultModel: 'openai/gpt-image-2.6-sunburst',
    models: [
      {
        id: 'google/gemini-3-pro-image',
        name: 'Nano Banana Pro',
        aspectRatios: ['1:1', '16:9'],
        maxReferenceImages: 4,
        referenceModes: ['guide', 'preserve'],
        geometryFidelity: 'best_effort',
        seed: false,
      },
    ],
  },
  video: {
    enabled: true,
    defaultModel: 'google/veo-3.1',
    models: [
      {
        id: 'google/veo-3.1',
        name: 'Veo 3.1',
        aspectRatios: ['16:9', '9:16'],
        durationsSeconds: [4, 6, 8],
        defaultDurationSeconds: 8,
        resolutions: ['720p', '1080p'],
        defaultResolution: '720p',
        startFrame: true,
        endFrame: true,
        maxReferenceImages: 3,
        referenceDurationsSeconds: [8],
        audio: true,
        seed: true,
      },
    ],
  },
  limits: {
    promptMaxLength: 4000,
    negativePromptMaxLength: 1000,
    externalIdMaxLength: 200,
    referenceMaxBytes: 10485760,
    referenceContentTypes: ['image/png', 'image/jpeg', 'image/webp'],
    maxActivePerUser: 5,
    maxActivePerApp: 10,
    generationTimeoutSeconds: 1800,
    outputUrlTtlSeconds: 3600,
  },
};

/** Responde na ordem dada e guarda o que recebeu. */
export function fakeServer(...replies: Reply[]) {
  const queue = [...replies];
  const calls: Array<{ url: string; method: string; headers: Headers; body: BodyInit | null | undefined }> = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}): Promise<Response> => {
    calls.push({ url, method: init.method ?? 'GET', headers: new Headers(init.headers), body: init.body });
    const next = queue.shift();
    if (!next) throw new Error(`chamada inesperada: ${url}`);
    if (next instanceof Error) throw next;
    return typeof next === 'function' ? next(init) : next;
  });
  return { calls, fetchImpl: fetchImpl as unknown as typeof fetch, pending: () => queue.length };
}

/** Só termina quando o `signal` aborta, como uma conexão presa. */
export const hangs: Reply = (init) =>
  new Promise((_resolve, reject) => {
    if (init.signal?.aborted) return reject(init.signal.reason);
    init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
  });
