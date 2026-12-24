import { describe, expect, it, vi } from 'vitest';
import { AdaflowClient, documentPart } from './index.js';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(...responses: Response[]) {
  const queue = [...responses];
  const gateway = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error('chamada inesperada ao gateway');
    return next;
  });
  const client = new AdaflowClient({
    baseUrl: 'https://gw.example.com',
    appToken: 'fake-token',
    fetch: gateway as unknown as typeof fetch,
    retry: false,
  });
  const init = (i: number) => gateway.mock.calls[i]?.[1];
  return {
    client,
    gateway,
    url: (i: number) => gateway.mock.calls[i]?.[0],
    method: (i: number) => init(i)?.method,
    header: (i: number, name: string) => new Headers(init(i)?.headers).get(name),
    body: (i: number) => JSON.parse(String(init(i)?.body)) as unknown,
  };
}

const content = { name: 'Redator', description: 'Escreve', instructions: 'Seja breve.' };

describe('app.current', () => {
  it('lê a situação do app na organização', async () => {
    const { client, url } = setup(json({ enabled: true, availability: 'ORGANIZATION' }));
    await expect(client.app.current()).resolves.toMatchObject({ enabled: true });
    expect(url(0)).toBe('https://gw.example.com/v1/integrated-apps/current');
  });

  it('503 vira erro, e não "não habilitado"', async () => {
    const { client } = setup(json({ message: 'x', code: 'INTEGRATED_APP_CHECK_UNAVAILABLE' }, 503));
    await expect(client.app.current()).rejects.toMatchObject({ status: 503, code: 'INTEGRATED_APP_CHECK_UNAVAILABLE' });
  });
});

describe('app.syncSpecialist', () => {
  it('manda o conteúdo por PUT na chave do app', async () => {
    const { client, url, method, body } = setup(json({ id: 'e1', outcome: 'created' }, 201));
    await expect(client.app.syncSpecialist('redator', content)).resolves.toMatchObject({ outcome: 'created' });
    expect(url(0)).toBe('https://gw.example.com/v1/integrated-apps/specialists/redator');
    expect(method(0)).toBe('PUT');
    expect(body(0)).toEqual(content);
  });

  it('separa ferramentas omitidas, nenhuma e o padrão', async () => {
    const ok = () => json({ outcome: 'updated' });
    const { client, body } = setup(ok(), ok(), ok());
    await client.app.syncSpecialist('redator', content);
    await client.app.syncSpecialist('redator', { ...content, tools: [] });
    await client.app.syncSpecialist('redator', { ...content, tools: null });
    expect(body(0)).not.toHaveProperty('tools');
    expect(body(1)).toHaveProperty('tools', []);
    expect(body(2)).toHaveProperty('tools', null);
  });

  it('edição feita na tela chega com o código e os campos em conflito', async () => {
    const conflict = { message: 'x', code: 'INTEGRATED_APP_SPECIALIST_EDITED', conflictingFields: ['instructions'] };
    const { client } = setup(json(conflict, 409));
    await expect(client.app.syncSpecialist('redator', content)).rejects.toMatchObject({
      status: 409,
      code: 'INTEGRATED_APP_SPECIALIST_EDITED',
      body: { conflictingFields: ['instructions'] },
    });
  });
});

describe('app.notify', () => {
  const notice = { recipients: ['u1'], subject: 'Vence em 7 dias', text: 'O contrato vence em 29/12.' };

  it('manda a chave no cabeçalho, fora do corpo', async () => {
    const { client, url, header, body } = setup(json({ id: 'n1', recipients: [] }));
    await client.app.notify({ ...notice, idempotencyKey: 'vencimento:123' });
    expect(url(0)).toBe('https://gw.example.com/v1/app-notifications');
    expect(header(0, 'idempotency-key')).toBe('vencimento:123');
    expect(header(0, 'x-ada-token')).toBe('fake-token');
    expect(body(0)).toEqual(notice);
  });

  it('207 devolve quem falhou, sem lançar', async () => {
    const { client } = setup(json({ recipients: [{ userId: 'u1', status: 'partial', retryable: true }] }, 207));
    const result = await client.app.notify({ ...notice, idempotencyKey: 'vencimento:123' });
    expect(result.recipients[0]).toMatchObject({ status: 'partial', retryable: true });
  });

  it('nunca repete sozinho o envio que falhou', async () => {
    const { client, gateway } = setup(json({ message: 'x' }, 503));
    await expect(client.app.notify({ ...notice, idempotencyKey: 'vencimento:123' })).rejects.toMatchObject({ status: 503 });
    expect(gateway).toHaveBeenCalledTimes(1);
  });
});

describe('documents.text', () => {
  const page = (position: number, text: string, offset = 0, truncated = false) => ({
    position, pageNumber: position, label: null, text, offset, truncated,
  });
  const part = (pages: unknown[], next: unknown) =>
    json({ fileId: 'd1', fileName: 'a.pdf', contentType: 'application/pdf', extractionMethod: 'DIRECT', pageSource: 'page', total: 2, pages, next });

  it('pede uma página só', async () => {
    const { client, url } = setup(part([page(3, 'oi')], null));
    const result = await client.documents.text('d1', { from: 3, limit: 1 });
    expect(url(0)).toBe('https://gw.example.com/v1/documents/d1/text?from=3&limit=1');
    expect(result.pages[0]?.pageNumber).toBe(3);
  });

  it('allText junta a página cortada e segue até o fim', async () => {
    const { client, url } = setup(
      part([page(1, 'um'), page(2, 'do', 0, true)], { from: 2, offset: 2 }),
      part([page(2, 'is', 2)], null),
    );
    const result = await client.documents.allText('d1');
    expect(url(1)).toBe('https://gw.example.com/v1/documents/d1/text?from=2&offset=2&limit=50');
    expect(result.pages.map((p) => p.text)).toEqual(['um', 'dois']);
    expect(result.pages[1]).toMatchObject({ offset: 0, truncated: false });
    expect(result.next).toBeNull();
  });
});

describe('documentPart', () => {
  it('manda só o id, no formato que o chat entende', () => {
    expect(documentPart('d1')).toEqual({ type: 'file', file: { file_id: 'd1' } });
  });
});

describe('governance.track de rotina', () => {
  it('leva o autor de sistema e a data em que aconteceu', async () => {
    const { client, body } = setup(json({ accepted: 1, duplicated: 0, rejected: [] }));
    const occurredAt = '2026-11-01T03:00:00.000Z';
    await client.governance.track(
      { action: 'app.item.vencido', resource: 'Item', actorType: 'system', occurredAt, eventId: 'e1' },
      { app: 'em-dia' },
    );
    expect(body(0)).toMatchObject({ events: [{ actorType: 'system', occurredAt, app: 'em-dia' }] });
  });
});
