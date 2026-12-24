import { computeBackoffMs } from '../tracker-core.js';
import { sleep } from '../http.js';
import { isHttps } from './media-parse.js';
import { AdaflowMediaError, type MediaOutput, type PresignedMediaUpload } from './media-types.js';

/**
 * Conversa com o armazenamento, por URL assinada e sem a credencial da
 * Adaflow. A URL dá acesso ao arquivo, então nunca entra em mensagem de erro.
 */

const PUT_ATTEMPTS = 3;
const PUT_RETRYABLE = new Set([429, 502, 503, 504]);
const BACKOFF = { baseMs: 300, capMs: 5_000 };

/** Limita `run` no tempo, até o fim do corpo, sem perder o `signal` de quem chamou. */
export async function withDeadline<T>(
  ms: number,
  signal: AbortSignal | undefined,
  timeoutError: () => Error,
  run: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(timeoutError()), ms);
  try {
    return await run(controller.signal);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

const discard = (res: Response) => res.body?.cancel().catch(() => undefined);

/** PUT dos bytes. Repetir é seguro: grava o mesmo conteúdo no mesmo lugar. */
export async function putBytes(
  fetchImpl: typeof fetch,
  target: PresignedMediaUpload,
  body: Blob | Uint8Array,
  signal: AbortSignal,
  retry: boolean,
): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    let status: number | undefined;
    try {
      const res = await fetchImpl(target.uploadUrl, {
        method: target.method,
        headers: target.headers,
        // Cast: Uint8Array<ArrayBufferLike> não satisfaz BodyInit no TS 5.9, mas é aceito em runtime.
        body: body as BodyInit,
        redirect: 'error',
        signal,
      });
      await discard(res);
      if (res.ok) return;
      status = res.status;
    } catch {
      signal.throwIfAborted();
    }
    const repeatable = status === undefined || PUT_RETRYABLE.has(status);
    if (!retry || !repeatable || attempt + 1 >= PUT_ATTEMPTS) {
      throw new AdaflowMediaError(
        'upload_failed',
        `O armazenamento não recebeu a imagem (${status === undefined ? 'falha de rede' : `HTTP ${status}`}). Envie de novo.`,
        status,
      );
    }
    await sleep(computeBackoffMs(attempt, undefined, BACKOFF), signal);
  }
}

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) => bytes.every((b, i) => data[offset + i] === b);
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

const SIGNATURES: Record<string, (data: Uint8Array) => boolean> = {
  'image/png': (d) => startsWith(d, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': (d) => startsWith(d, [0xff, 0xd8, 0xff]),
  'image/webp': (d) => startsWith(d, ascii('RIFF')) && startsWith(d, ascii('WEBP'), 8),
  'video/mp4': (d) => startsWith(d, ascii('ftyp'), 4),
  'video/webm': (d) => startsWith(d, [0x1a, 0x45, 0xdf, 0xa3]),
};

const mimeOf = (contentType: string) => contentType.split(';')[0]?.trim().toLowerCase() ?? '';

function tooLarge(maxBytes: number): AdaflowMediaError {
  return new AdaflowMediaError('output_too_large', `O arquivo gerado passa do limite de ${maxBytes} bytes.`);
}

function mismatch(): AdaflowMediaError {
  return new AdaflowMediaError('output_type_mismatch', 'O arquivo gerado não é do tipo que a plataforma informou.');
}

async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (Number(res.headers.get('content-length')) > maxBytes) {
    await discard(res);
    throw tooLarge(maxBytes);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooLarge(maxBytes);
    }
    chunks.push(value);
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return data;
}

export async function downloadOutput(
  fetchImpl: typeof fetch,
  output: MediaOutput,
  type: 'image' | 'video',
  maxBytes: number,
  signal: AbortSignal,
): Promise<{ data: Uint8Array; contentType: string }> {
  const contentType = mimeOf(output.contentType);
  const matches = SIGNATURES[contentType];
  if (!matches || !contentType.startsWith(`${type}/`)) throw mismatch();
  if (!isHttps(output.url)) {
    throw new AdaflowMediaError('download_failed', 'O endereço do arquivo gerado não é https.');
  }

  try {
    const res = await fetchImpl(output.url, { redirect: 'error', signal });
    if (!res.ok) {
      await discard(res);
      throw new AdaflowMediaError('download_failed', `O armazenamento recusou o arquivo (HTTP ${res.status}).`, res.status);
    }
    const served = res.headers.get('content-type');
    if (served && mimeOf(served) !== contentType) {
      await discard(res);
      throw mismatch();
    }
    const data = await readLimited(res, maxBytes);
    if (!matches(data)) throw mismatch();
    return { data, contentType };
  } catch (err) {
    signal.throwIfAborted();
    if (err instanceof AdaflowMediaError) throw err;
    throw new AdaflowMediaError('download_failed', 'Falha de rede ao baixar o arquivo gerado. Tente de novo.');
  }
}
