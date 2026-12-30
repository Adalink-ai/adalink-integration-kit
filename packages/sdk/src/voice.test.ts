import { describe, expect, it, vi } from 'vitest';
import { AdaflowApiError, AdaflowClient, MAX_DICTATION_BYTES } from './index.js';

const AUDIO = new Uint8Array([1, 2, 3]);
const RESULT = { transcript: 'Concretagem do pilar P4', durationSeconds: 4.5, model: 'openai/whisper-1' };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(reply: () => Response = () => json(RESULT)) {
  const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => reply());
  const client = new AdaflowClient({
    baseUrl: 'https://gw.example.com',
    jwt: 'token-da-pessoa',
    fetch: fetchImpl as unknown as typeof fetch,
    retry: { baseMs: 1 },
  });
  return { voice: client.voice, fetchImpl };
}

describe('voice.transcribe', () => {
  it('manda o áudio em multipart com o JWT da pessoa e devolve o texto', async () => {
    const { voice, fetchImpl } = setup();
    await expect(
      voice.transcribe({ data: AUDIO, contentType: 'audio/webm;codecs=opus', durationSeconds: 4.5 }),
    ).resolves.toEqual(RESULT);

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect([url, init?.method]).toEqual(['https://gw.example.com/v1/voice/stt', 'POST']);
    const headers = new Headers(init?.headers);
    expect(headers.get('authorization')).toBe('Bearer token-da-pessoa');
    // O fetch é quem põe o boundary: content-type fixo quebraria o multipart.
    expect(headers.has('content-type')).toBe(false);

    const form = init?.body as FormData;
    const file = form.get('audio') as File;
    expect([file.name, file.type]).toEqual(['ditado.webm', 'audio/webm']);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(AUDIO);
    expect(form.get('durationSeconds')).toBe('4.5');
  });

  it('sem duração, o campo não vai', async () => {
    const { voice, fetchImpl } = setup();
    await voice.transcribe({ data: new Blob([AUDIO]), contentType: 'audio/mp4' });
    expect((fetchImpl.mock.calls[0]![1]?.body as FormData).has('durationSeconds')).toBe(false);
  });

  it.each([
    ['vazio', new Uint8Array(), 'audio/webm', /vazio/],
    ['acima do teto', new Uint8Array(MAX_DICTATION_BYTES + 1), 'audio/webm', /acima de/],
    ['de formato não aceito', AUDIO, 'audio/flac', /Formato/],
  ])('recusa áudio %s sem chamar a plataforma', async (_case, data, contentType, message) => {
    const { voice, fetchImpl } = setup();
    await expect(voice.transcribe({ data, contentType: contentType as 'audio/webm' })).rejects.toThrow(message);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('não repete em 503: cada envio pode ser cobrado', async () => {
    const { voice, fetchImpl } = setup(() => json({ code: 'VOICE_DICTATION_UNAVAILABLE', message: 'fora' }, 503));
    await expect(voice.transcribe({ data: AUDIO, contentType: 'audio/ogg' })).rejects.toMatchObject({
      status: 503,
      code: 'VOICE_DICTATION_UNAVAILABLE',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('sessão sem o escopo chega como isScopeError', async () => {
    const { voice } = setup(() => json({ code: 'SCOPE_REQUIRED', message: 'sem permissão' }, 403));
    const error = await voice.transcribe({ data: AUDIO, contentType: 'audio/ogg' }).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(AdaflowApiError);
    expect((error as AdaflowApiError).isScopeError).toBe(true);
  });
});
