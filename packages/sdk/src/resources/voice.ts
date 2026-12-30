import type { CallOptions, HttpTransport } from '../http.js';

/** Formatos que a plataforma aceita. Parâmetros como `;codecs=opus` são ignorados. */
export type DictationContentType =
  | 'audio/webm'
  | 'audio/ogg'
  | 'audio/mp4'
  | 'audio/mpeg'
  | 'audio/wav'
  | 'audio/x-wav';

/** Extensão de cada formato: o arquivo precisa de nome no multipart. */
const EXTENSIONS: ReadonlyMap<string, string> = new Map<DictationContentType, string>([
  ['audio/webm', 'webm'],
  ['audio/ogg', 'ogg'],
  ['audio/mp4', 'm4a'],
  ['audio/mpeg', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/x-wav', 'wav'],
]);

/** Limite por áudio: cerca de 5 minutos de Opus a 24 kbps. */
export const MAX_DICTATION_BYTES = 1_000_000;

export interface TranscribeParams {
  data: Uint8Array | ArrayBuffer | Blob;
  /** Ex.: o `mimeType` do `MediaRecorder` (`audio/webm;codecs=opus`). */
  contentType: DictationContentType | `${DictationContentType};${string}`;
  /** Duração medida pelo app. Só conta na cobrança quando o provedor não informa a dele. */
  durationSeconds?: number;
}

export interface Transcription {
  /** Vazio quando o áudio não tem fala, que também é cobrado. */
  transcript: string;
  /** Duração cobrada. */
  durationSeconds: number;
  /** Modelo que transcreveu, ex.: `openai/whisper-1`. */
  model: string;
}

/**
 * Áudio curto para texto, com a sessão `sso-app` da pessoa (escopo
 * `voice:dictation`) e a permissão `chat.voice.use`.
 */
export class VoiceResource {
  constructor(private readonly http: HttpTransport) {}

  /**
   * Transcreve um ditado em português. Cada chamada é cobrada e o SDK não a
   * repete sozinho. Mostre o texto à pessoa antes de gravá-lo como registro.
   */
  async transcribe(params: TranscribeParams, options?: CallOptions): Promise<Transcription> {
    const { data, contentType, durationSeconds } = params;
    const type = (contentType.split(';')[0] ?? '').trim().toLowerCase();
    const extension = EXTENSIONS.get(type);
    if (!extension) throw new Error('Formato de áudio não aceito.');
    const size = data instanceof Blob ? data.size : data.byteLength;
    if (size === 0) throw new Error('Áudio vazio: nada a transcrever.');
    if (size > MAX_DICTATION_BYTES) throw new Error(`Áudio acima de ${MAX_DICTATION_BYTES} bytes.`);

    const form = new FormData();
    // Cast: Uint8Array<ArrayBufferLike> não satisfaz BlobPart no TS 5.9, mas é aceito em runtime.
    form.append('audio', new Blob([data as BlobPart], { type }), `ditado.${extension}`);
    if (durationSeconds !== undefined) form.append('durationSeconds', String(durationSeconds));
    return this.http.requestJson<Transcription>('/v1/voice/stt', { ...options, method: 'POST', body: form });
  }
}
