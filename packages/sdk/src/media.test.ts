import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdaflowClient, AdaflowApiError, isMediaFinished, type AdaflowClientOptions } from './index.js';
import {
  capabilities, completed, confirmed, fakeServer, GATEWAY, generation, GENERATION_ID, hangs, json, output, PNG,
  presigned, refusal, STORAGE, TOKEN, UPLOAD_ID, video, type Reply,
} from './media-fake-server.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup(replies: Reply[], options: AdaflowClientOptions = {}) {
  const server = fakeServer(...replies);
  const client = new AdaflowClient({
    baseUrl: GATEWAY,
    jwt: TOKEN,
    fetch: server.fetchImpl,
    retry: { baseMs: 1 },
    ...options,
  });
  return { media: client.media, ...server };
}

const MEDIA = `${GATEWAY}/v1/integrated-apps/media`;
const image = { idempotencyKey: 'obra-123:frontal:1', prompt: 'Fachada ao entardecer' };
const caught = (promise: Promise<unknown>) => promise.then(() => undefined, (err: unknown) => err as Error & { code?: string });
const headersOf = (call?: { headers: Headers }) => {
  const found: Record<string, string> = {};
  call?.headers.forEach((value, name) => (found[name] = value));
  return found;
};
const network = () => new TypeError('fetch failed');

describe('media.capabilities', () => {
  it('lê modelos e limites com o JWT da pessoa', async () => {
    const { media, calls } = setup([json(capabilities)]);
    await expect(media.capabilities()).resolves.toEqual(capabilities);
    expect(calls[0]?.url).toBe(`${MEDIA}/capabilities`);
    expect(calls[0]?.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
  });

  it('tipo desligado chega como enabled false', async () => {
    const off = { ...capabilities, video: { enabled: false, defaultModel: null, models: [] } };
    const { media } = setup([json(off)]);
    await expect(media.capabilities()).resolves.toMatchObject({ video: { enabled: false, defaultModel: null } });
  });
});

describe('valor ausente', () => {
  it('modelo padrão, resolução e externalId vazios viram null', async () => {
    const models = capabilities.video.models.map((m) => ({ ...m, defaultResolution: null, resolutions: [] }));
    const body = { ...capabilities, video: { enabled: true, defaultModel: '', models } };
    const { media } = setup([json(body), json(generation({ externalId: '' }))]);
    const { video: read } = await media.capabilities();
    expect(read.defaultModel).toBeNull();
    expect(read.models[0]?.defaultResolution).toBeNull();
    await expect(media.get(GENERATION_ID)).resolves.toMatchObject({ externalId: null });
  });
});

describe('media.createImage e media.createVideo', () => {
  it('manda a chave no cabeçalho e só os campos do contrato no corpo', async () => {
    const { media, calls } = setup([json(generation(), 202)]);
    const extra = { organizationId: 'outra' };
    const created = await media.createImage({
      ...image, ...extra, referenceImages: [{ uploadId: UPLOAD_ID }], referenceMode: 'preserve', aspectRatio: '16:9',
    });
    expect(created).toMatchObject({ id: GENERATION_ID, status: 'queued', replayed: false });
    expect(calls[0]).toMatchObject({ url: `${MEDIA}/images`, method: 'POST' });
    expect(calls[0]?.headers.get('idempotency-key')).toBe(image.idempotencyKey);
    expect(JSON.parse(String(calls[0]?.body))).toEqual({
      prompt: image.prompt, referenceImages: [{ uploadId: UPLOAD_ID }], referenceMode: 'preserve', aspectRatio: '16:9',
    });
  });

  it('vídeo leva os quadros inicial e final', async () => {
    const { media, calls } = setup([json(video(), 202)]);
    const created = await media.createVideo({
      ...image, startFrame: { generationId: GENERATION_ID }, endFrame: { uploadId: UPLOAD_ID }, durationSeconds: 8,
    });
    expect(created.parameters.resolution).toBe('1080p');
    expect(calls[0]?.url).toBe(`${MEDIA}/videos`);
    expect(JSON.parse(String(calls[0]?.body))).toMatchObject({
      startFrame: { generationId: GENERATION_ID }, endFrame: { uploadId: UPLOAD_ID },
    });
  });

  it('avisa quando a chave já tinha sido usada', async () => {
    const { media } = setup([json(completed(), 202, { 'idempotency-replayed': 'true' })]);
    await expect(media.createImage(image)).resolves.toMatchObject({ replayed: true, status: 'completed' });
  });

  it.each([undefined, '', 'curta', 'com espaço aqui', 'x'.repeat(201)])('recusa a chave %j sem chamar a plataforma', async (key) => {
    const { media, calls } = setup([]);
    const err = await caught(media.createImage({ ...image, idempotencyKey: key as string }));
    expect(err).toMatchObject({ name: 'AdaflowMediaError', code: 'invalid_argument' });
    expect(calls).toHaveLength(0);
  });

  it.each([{}, { uploadId: UPLOAD_ID, generationId: GENERATION_ID }, { uploadId: '../generations' }])(
    'recusa a referência %j',
    async (reference) => {
      const { media, calls } = setup([]);
      const params = { ...image, startFrame: reference as { uploadId: string } };
      await expect(media.createVideo(params)).rejects.toMatchObject({ code: 'invalid_argument' });
      expect(calls).toHaveLength(0);
    },
  );

  it.each([
    ['429', () => refusal(429)],
    ['503', () => refusal(503)],
    ['falha de rede', network],
  ])('repete depois de %s com a mesma chave e o mesmo corpo', async (_name, failure) => {
    const { media, calls } = setup([failure(), json(generation(), 202)]);
    await expect(media.createImage(image)).resolves.toMatchObject({ status: 'queued' });
    expect(calls).toHaveLength(2);
    expect(calls[1]?.headers.get('idempotency-key')).toBe(calls[0]?.headers.get('idempotency-key'));
    expect(calls[1]?.body).toBe(calls[0]?.body);
  });

  it('espera o Retry-After antes de repetir', async () => {
    vi.useFakeTimers();
    const { media, calls } = setup([refusal(429, undefined, { 'retry-after': '3' }), json(generation(), 202)]);
    const pending = media.createImage(image);
    await vi.advanceTimersByTimeAsync(2_900);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    await expect(pending).resolves.toMatchObject({ status: 'queued' });
  });

  it('Retry-After longo volta como erro, sem repetir antes da hora', async () => {
    const { media, calls } = setup([refusal(429, 'TOO_MANY_ACTIVE_GENERATIONS', { 'retry-after': '3600' })]);
    await expect(media.createImage(image)).rejects.toMatchObject({
      status: 429, code: 'TOO_MANY_ACTIVE_GENERATIONS', retryAfterMs: 3_600_000,
    });
    expect(calls).toHaveLength(1);
  });

  describe('pedido igual ainda em preparo (409 IDEMPOTENCY_KEY_IN_PROGRESS)', () => {
    const inProgress = (retryAfter = '0.001') =>
      refusal(409, 'IDEMPOTENCY_KEY_IN_PROGRESS', { 'retry-after': retryAfter }, { retryable: true, retryAfterSeconds: 2 });

    it.each(['createImage', 'createVideo'] as const)('%s repete com a mesma chave e o mesmo corpo', async (method) => {
      const body = method === 'createImage' ? generation() : video();
      const { media, calls } = setup([inProgress(), json(body, 202, { 'idempotency-replayed': 'true' })]);
      await expect(media[method](image)).resolves.toMatchObject({ id: GENERATION_ID, replayed: true });
      expect(calls.map((c) => c.headers.get('idempotency-key'))).toEqual([image.idempotencyKey, image.idempotencyKey]);
      expect(calls[1]?.body).toBe(calls[0]?.body);
    });

    it('espera os 2 s do Retry-After', async () => {
      vi.useFakeTimers();
      const { media, calls } = setup([inProgress('2'), json(generation(), 202)]);
      const pending = media.createImage(image);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      await expect(pending).resolves.toMatchObject({ status: 'queued' });
    });

    it('esgota as tentativas e devolve o erro', async () => {
      const { media, calls } = setup([inProgress(), inProgress(), inProgress()]);
      await expect(media.createImage(image)).rejects.toMatchObject({
        name: 'AdaflowApiError', status: 409, code: 'IDEMPOTENCY_KEY_IN_PROGRESS', body: { retryable: true },
      });
      expect(calls).toHaveLength(3);
    });

    it('não repete com Retry-After longo nem com retry: false', async () => {
      const long = setup([inProgress('60')]);
      await expect(long.media.createImage(image)).rejects.toMatchObject({ status: 409, retryAfterMs: 60_000 });
      const off = setup([inProgress()], { retry: false });
      await expect(off.media.createImage(image)).rejects.toMatchObject({ status: 409 });
      expect([long.calls.length, off.calls.length]).toEqual([1, 1]);
    });

    it('o signal interrompe a espera', async () => {
      const controller = new AbortController();
      const { media, calls } = setup([inProgress('2')]);
      const pending = caught(media.createImage(image, { signal: controller.signal }));
      await vi.waitFor(() => expect(calls).toHaveLength(1));
      controller.abort(new Error('pessoa desistiu'));
      expect((await pending)?.message).toBe('pessoa desistiu');
      expect(calls).toHaveLength(1);
    });

    it('os outros 409 não se repetem, nem com Retry-After', async () => {
      const conflict = setup([refusal(409, 'IDEMPOTENCY_KEY_CONFLICT', { 'retry-after': '0.001' })]);
      await expect(conflict.media.createImage(image)).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_CONFLICT' });
      const cancel = setup([refusal(409, 'GENERATION_NOT_CANCELABLE', { 'retry-after': '0.001' })]);
      await expect(cancel.media.cancel(GENERATION_ID)).rejects.toMatchObject({ code: 'GENERATION_NOT_CANCELABLE' });
      expect([conflict.calls.length, cancel.calls.length]).toEqual([1, 1]);
    });
  });

  it('retry: false vale também aqui', async () => {
    const { media, calls } = setup([refusal(503)], { retry: false });
    await expect(media.createImage(image)).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(1);
  });
});

describe('recusas da plataforma', () => {
  it.each([
    [400, 'IDEMPOTENCY_KEY_REQUIRED'], [402, 'INSUFFICIENT_CREDITS'], [403, 'INTEGRATED_APP_IDENTITY_REQUIRED'],
    [409, 'IDEMPOTENCY_KEY_CONFLICT'], [422, 'REFERENCE_INVALID'], [422, 'MODEL_NOT_AVAILABLE'],
  ])('%i %s chega com o código e não se repete', async (status, code) => {
    const { media, calls } = setup([refusal(status, code)]);
    const err = await caught(media.createImage(image));
    expect(err).toBeInstanceOf(AdaflowApiError);
    expect(err).toMatchObject({ status, code });
    expect(calls).toHaveLength(1);
  });

  it('422 mantém o campo recusado', async () => {
    const { media } = setup([refusal(422, 'UNSUPPORTED_PARAMETER', {}, { field: 'seed' })]);
    await expect(media.createImage(image)).rejects.toMatchObject({ body: { field: 'seed' } });
  });

  it('sessão antiga pede para entrar de novo', async () => {
    const { media } = setup([json({ error: 'scope_required', code: 'SCOPE_REQUIRED', message: 'x' }, 403)]);
    const err = await caught(media.createImage(image));
    expect(err).toMatchObject({ status: 403, code: 'SCOPE_REQUIRED', isScopeError: true });
    expect(err?.message).toContain('entrar de novo');
  });

  it('com a flag desligada no meio, a geração em andamento ainda se consulta, baixa e cancela', async () => {
    const off = () => json({ statusCode: 403, message: 'Recurso desligado' }, 403);
    const file = new Response(PNG, { headers: { 'content-type': 'image/png' } });
    const { media, pending } = setup([
      off(), off(), off(), json(completed()), json(completed()), file, json(generation({ status: 'canceled' })),
    ]);
    const refused = { status: 403, code: undefined };
    await expect(media.capabilities()).rejects.toMatchObject(refused);
    await expect(media.list()).rejects.toMatchObject(refused);
    await expect(media.createImage(image)).rejects.toMatchObject(refused);
    await expect(media.waitFor(GENERATION_ID)).resolves.toMatchObject({ status: 'completed' });
    await expect(media.download(GENERATION_ID)).resolves.toMatchObject({ data: PNG });
    await expect(media.cancel(GENERATION_ID)).resolves.toMatchObject({ status: 'canceled' });
    expect(pending()).toBe(0);
  });

  it('flag desligada ou falta de permissão é 403 sem ser erro de escopo', async () => {
    const { media } = setup([json({ statusCode: 403, message: 'Recurso desligado', error: 'Forbidden' }, 403)]);
    await expect(media.createImage(image)).rejects.toMatchObject({
      isPermissionError: true, isScopeError: false, message: 'Recurso desligado',
    });
  });

  it.each(['MODULE_NOT_ENABLED', 'DLP_BLOCKED'])('lê %s de errorCode', async (errorCode) => {
    const { media } = setup([json({ statusCode: 403, message: 'x', error: 'Forbidden', errorCode }, 403)]);
    await expect(media.createImage(image)).rejects.toMatchObject({ code: errorCode });
  });

  it('cota esgotada desiste depois das tentativas', async () => {
    const { media, calls } = setup([refusal(429), refusal(429), refusal(429)]);
    await expect(media.createImage(image)).rejects.toMatchObject({ isRateLimit: true });
    expect(calls).toHaveLength(3);
  });

  it('geração de outro app é 404', async () => {
    const { media } = setup([refusal(404, 'MEDIA_GENERATION_NOT_FOUND')]);
    await expect(media.get(GENERATION_ID)).rejects.toMatchObject({ code: 'MEDIA_GENERATION_NOT_FOUND' });
  });
});

describe('credencial', () => {
  it('app token é recusado sem chamar a plataforma', async () => {
    const { media, calls } = setup([], { jwt: undefined, appToken: 'chave-do-app' });
    await expect(media.capabilities()).rejects.toMatchObject({ code: 'user_session_required' });
    expect(calls).toHaveLength(0);
  });

  it('não funciona no navegador', async () => {
    vi.stubGlobal('window', {});
    vi.stubGlobal('document', {});
    const { media, calls } = setup([]);
    await expect(media.capabilities()).rejects.toMatchObject({ code: 'server_only' });
    expect(calls).toHaveLength(0);
  });

  it('o token não aparece no erro, nem quando está malformado', async () => {
    const { media, calls } = setup([], { jwt: `${TOKEN}\nresto` });
    const err = await caught(media.capabilities());
    expect(err?.message).toContain('Credencial inválida');
    expect(`${err?.stack}${JSON.stringify(err)}`).not.toContain(TOKEN);
    expect(calls).toHaveLength(0);
  });
});

describe('resposta fora do contrato', () => {
  it.each([
    ['situação desconhecida', generation({ status: 'pausado' }), 'status'],
    ['tipo desconhecido', generation({ type: 'audio' }), 'type'],
    ['sem id', generation({ id: undefined }), 'id'],
    ['charged em texto', generation({ charged: 'sim' }), 'charged'],
    ['data inválida', generation({ createdAt: 'ontem' }), 'createdAt'],
    ['saída sem url', completed({ output: { ...output, url: undefined } }), 'output.url'],
    ['lista no lugar do objeto', [], 'geração'],
  ])('%s', async (_name, body, field) => {
    const { media } = setup([json(body)]);
    const err = await caught(media.get(GENERATION_ID));
    expect(err).toMatchObject({ code: 'invalid_response' });
    expect(err?.message).toContain(field);
    expect(err?.message).not.toContain('segredo');
  });

  it('corpo que não é JSON', async () => {
    const { media } = setup([new Response('<html>', { status: 200 })]);
    await expect(media.get(GENERATION_ID)).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('criação de imagem que devolve vídeo', async () => {
    const { media } = setup([json(video(), 202)]);
    await expect(media.createImage(image)).rejects.toMatchObject({ code: 'invalid_response' });
  });

  it('código de falha novo não esconde que a geração falhou', async () => {
    const error = { code: 'ALGO_NOVO', message: 'Não deu', retryable: true };
    const { media } = setup([json(generation({ status: 'failed', error }))]);
    await expect(media.get(GENERATION_ID)).resolves.toMatchObject({
      status: 'failed', error: { code: 'GENERATION_FAILED', message: 'Não deu', retryable: true },
    });
  });
});

describe('media.uploadReference', () => {
  const file = { fileName: 'captura.png', contentType: 'image/png' as const, data: PNG };

  it('envia os bytes sem credencial e confirma', async () => {
    const { media, calls } = setup([json(presigned()), new Response(null), json(confirmed)]);
    await expect(media.uploadReference(file)).resolves.toEqual(confirmed);
    expect(calls.map((c) => `${c.method} ${c.url.split('?')[0]}`)).toEqual([
      `POST ${MEDIA}/uploads/presign`, `PUT ${STORAGE}/entrada`, `POST ${MEDIA}/uploads/${UPLOAD_ID}/confirm`,
    ]);
    expect(JSON.parse(String(calls[0]?.body))).toEqual({ fileName: 'captura.png', contentType: 'image/png', size: 11 });
    expect(headersOf(calls[1])).toEqual({ 'content-type': 'image/png' });
    expect(calls[2]?.body).toBeUndefined();
  });

  it('repete o PUT e o confirm, mas não o presign', async () => {
    const ok = setup([json(presigned()), network(), new Response(null), refusal(503), json(confirmed)]);
    await expect(ok.media.uploadReference(file)).resolves.toEqual(confirmed);
    const bad = setup([refusal(503)]);
    await expect(bad.media.uploadReference(file)).rejects.toMatchObject({ status: 503 });
    expect(bad.calls).toHaveLength(1);
  });

  it('recusa do armazenamento não confirma nem mostra o endereço', async () => {
    const { media, calls } = setup([json(presigned()), new Response('x', { status: 403 })]);
    const err = await caught(media.uploadReference(file));
    expect(err).toMatchObject({ code: 'upload_failed', status: 403 });
    expect(err?.message).not.toContain('segredo');
    expect(calls).toHaveLength(2);
  });

  it.each([
    ['endereço http', { uploadUrl: 'http://storage.example.com/x' }],
    ['cabeçalho com credencial', { headers: { Authorization: 'Bearer x' } }],
  ])('não envia nada com %s', async (_name, change) => {
    const { media, calls } = setup([json(presigned(change))]);
    await expect(media.uploadReference(file)).rejects.toMatchObject({ code: 'invalid_response' });
    expect(calls).toHaveLength(1);
  });

  it('recusa arquivo vazio e acima de 10 MB antes de chamar', async () => {
    const { media, calls } = setup([]);
    for (const data of [new Uint8Array(0), new Uint8Array(10 * 1024 * 1024 + 1)]) {
      await expect(media.uploadReference({ ...file, data })).rejects.toMatchObject({ code: 'invalid_argument' });
    }
    expect(calls).toHaveLength(0);
  });

  it('PUT preso termina no prazo', async () => {
    const { media } = setup([json(presigned()), hangs]);
    await expect(media.uploadReference(file, { timeoutMs: 20 })).rejects.toMatchObject({ code: 'upload_failed' });
  });
});

describe('media.list e media.cancel', () => {
  it('filtra e segue o cursor', async () => {
    const { media, calls } = setup([json({ items: [completed()], nextCursor: 'c2' }), json({ items: [], nextCursor: null })]);
    const first = await media.list({ type: 'image', status: 'completed', externalId: 'obra-123', limit: 20 });
    await media.list({ cursor: first.nextCursor ?? undefined });
    expect(calls[0]?.url).toBe(`${MEDIA}/generations?type=image&status=completed&externalId=obra-123&limit=20`);
    expect(calls[1]?.url).toBe(`${MEDIA}/generations?cursor=c2`);
  });

  it('item fora do contrato aponta a posição', async () => {
    const { media } = setup([json({ items: [completed(), { id: 1 }], nextCursor: null })]);
    await expect(media.list()).rejects.toThrow('lista.items[1].id');
  });

  it('cancela, e repetir é seguro', async () => {
    const { media, calls } = setup([refusal(503), json(generation({ status: 'canceled' }))]);
    await expect(media.cancel(GENERATION_ID)).resolves.toMatchObject({ status: 'canceled' });
    expect(calls[1]).toMatchObject({ method: 'POST', url: `${MEDIA}/generations/${GENERATION_ID}/cancel` });
  });

  it('409 quando não dá para cancelar', async () => {
    const { media } = setup([refusal(409, 'GENERATION_NOT_CANCELABLE')]);
    await expect(media.cancel(GENERATION_ID)).rejects.toMatchObject({ code: 'GENERATION_NOT_CANCELABLE' });
  });

  it.each(['..', '../current', 'abc', ''])('id %j não vira caminho', async (id) => {
    const { media, calls } = setup([]);
    await expect(media.get(id)).rejects.toMatchObject({ code: 'invalid_argument' });
    await expect(media.cancel(id)).rejects.toMatchObject({ code: 'invalid_argument' });
    expect(calls).toHaveLength(0);
  });
});

describe('media.waitFor', () => {
  const processing = () => json(generation({ status: 'processing' }));

  it('imagem: começa em 3 s e cresce', async () => {
    vi.useFakeTimers();
    const { media, calls } = setup([processing(), processing(), json(completed())]);
    const pending = media.waitFor(GENERATION_ID);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(4_499);
    expect(calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ status: 'completed' });
  });

  it('vídeo: começa em 10 s', async () => {
    vi.useFakeTimers();
    const { media, calls } = setup([json(video()), json(video({ status: 'canceled' }))]);
    const pending = media.waitFor(GENERATION_ID);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toMatchObject({ status: 'canceled' });
  });

  it('concluída com a cobrança ainda não registrada encerra a espera', async () => {
    const { media, calls } = setup([json(completed({ charged: false }))]);
    await expect(media.waitFor(GENERATION_ID)).resolves.toMatchObject({ status: 'completed', charged: false });
    expect(calls).toHaveLength(1);
  });

  it.each(['failed', 'rejected', 'insufficient_credits', 'canceled'])('devolve %s sem lançar', async (status) => {
    const { media } = setup([json(generation({ status }))]);
    const result = await media.waitFor(GENERATION_ID);
    expect(result.status).toBe(status);
    expect(isMediaFinished(result)).toBe(true);
  });

  it('atravessa falha passageira', async () => {
    const { media } = setup([refusal(503), network(), refusal(429), json(completed())], { retry: false });
    await expect(media.waitFor(GENERATION_ID, { intervalMs: 1 })).resolves.toMatchObject({ status: 'completed' });
  });

  it('para na recusa definitiva', async () => {
    const { media, calls } = setup([refusal(404, 'MEDIA_GENERATION_NOT_FOUND')]);
    await expect(media.waitFor(GENERATION_ID)).rejects.toMatchObject({ status: 404 });
    expect(calls).toHaveLength(1);
  });

  it('desiste de plataforma fora do ar depois de 10 falhas seguidas', async () => {
    const { media, calls } = setup(Array.from({ length: 10 }, () => refusal(503)), { retry: false });
    await expect(media.waitFor(GENERATION_ID, { intervalMs: 1, maxIntervalMs: 1 })).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(10);
  });

  it('tempo esgotado, entre consultas e com consulta presa', async () => {
    for (const reply of [processing(), hangs]) {
      const { media } = setup([reply]);
      await expect(media.waitFor(GENERATION_ID, { waitTimeoutMs: 20 })).rejects.toMatchObject({ code: 'wait_timeout' });
    }
  });

  it('o signal interrompe a espera com o motivo de quem cancelou', async () => {
    const controller = new AbortController();
    const { media, calls } = setup([processing()]);
    const pending = caught(media.waitFor(GENERATION_ID, { signal: controller.signal }));
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    controller.abort(new Error('pessoa saiu da tela'));
    expect((await pending)?.message).toBe('pessoa saiu da tela');
    await expect(media.waitFor(GENERATION_ID, { signal: controller.signal })).rejects.toThrow('pessoa saiu da tela');
    expect(calls).toHaveLength(1);
  });
});

describe('media.download', () => {
  const file = (body: BodyInit | null = PNG, headers: Record<string, string> = { 'content-type': 'image/png' }) =>
    new Response(body, { headers });

  it('busca um endereço novo e baixa sem credencial', async () => {
    const { media, calls, fetchImpl } = setup([json(completed()), file()]);
    const result = await media.download(GENERATION_ID);
    expect(result.data).toEqual(PNG);
    expect(result).toMatchObject({ contentType: 'image/png', generation: { id: GENERATION_ID } });
    expect(calls[1]?.url).toBe(output.url);
    expect(headersOf(calls[1])).toEqual({});
    expect(vi.mocked(fetchImpl).mock.calls[1]?.[1]?.redirect).toBe('error');
  });

  it('com authFetch, o arquivo vem pelo fetch comum', async () => {
    const gateway = fakeServer(json(completed()));
    const { media, calls } = setup([file()], { jwt: undefined, authFetch: gateway.fetchImpl });
    await media.download(GENERATION_ID);
    expect(gateway.calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(output.url);
  });

  it('sem arquivo, diz a situação', async () => {
    const { media } = setup([json(completed({ output: null }))]);
    await expect(media.download(GENERATION_ID)).rejects.toMatchObject({ code: 'output_unavailable' });
  });

  it('corta acima do limite, declarado ou não', async () => {
    const declared = setup([json(completed()), file(PNG, { 'content-length': '9999' })]);
    await expect(declared.media.download(GENERATION_ID, { maxBytes: 100 })).rejects.toMatchObject({ code: 'output_too_large' });
    const streamed = setup([json(completed()), file()]);
    await expect(streamed.media.download(GENERATION_ID, { maxBytes: 10 })).rejects.toMatchObject({ code: 'output_too_large' });
  });

  it.each([
    ['cabeçalho diferente', output, () => file(PNG, { 'content-type': 'text/html' })],
    ['bytes diferentes', output, () => file('<html>nada de imagem</html>')],
    ['tipo fora da lista', { ...output, contentType: 'image/svg+xml' }, undefined],
    ['vídeo numa geração de imagem', { ...output, contentType: 'video/mp4' }, undefined],
  ])('recusa %s', async (_name, declared, reply) => {
    const { media } = setup([json(completed({ output: declared })), ...(reply ? [reply()] : [])]);
    await expect(media.download(GENERATION_ID)).rejects.toMatchObject({ code: 'output_type_mismatch' });
  });

  it.each([
    ['endereço http', { ...output, url: 'http://storage.example.com/x?assinatura=segredo' }, undefined],
    ['endereço vencido', output, () => new Response(null, { status: 403 })],
    ['falha de rede', output, () => new TypeError(`erro em ${output.url}`)],
  ])('%s vira erro sem mostrar o endereço', async (_name, declared, reply) => {
    const { media } = setup([json(completed({ output: declared })), ...(reply ? [reply()] : [])]);
    const err = await caught(media.download(GENERATION_ID));
    expect(err).toMatchObject({ code: 'download_failed' });
    expect(`${err?.stack}${JSON.stringify(err)}`).not.toContain('segredo');
  });

  it('corpo que para no meio termina no prazo', async () => {
    const stalled: Reply = (init) =>
      file(
        new ReadableStream({
          start(controller) {
            controller.enqueue(PNG);
            init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
          },
        }),
      );
    const { media } = setup([json(completed()), stalled]);
    await expect(media.download(GENERATION_ID, { timeoutMs: 30 })).rejects.toThrow('tempo limite');
  });
});
