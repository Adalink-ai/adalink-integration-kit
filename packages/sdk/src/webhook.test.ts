import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { AdaflowWebhookError, verifyWebhook } from './webhook.js';

const SECRET = 'whsec_teste';
const removed = {
  id: 'evt-1',
  type: 'organization.member.removed',
  occurredAt: '2026-12-18T12:00:00.000Z',
  data: { organizationId: 'org-1', userId: 'user-1', previousRole: 'MEMBER', reason: 'removed' },
};
const sign = (body: string, secret = SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

async function codeOf(promise: Promise<unknown>) {
  const err = await promise.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(AdaflowWebhookError);
  return [(err as AdaflowWebhookError).code, (err as AdaflowWebhookError).status];
}

describe('verifyWebhook', () => {
  it('aceita o corpo assinado, em texto ou bytes', async () => {
    const rawBody = JSON.stringify(removed);
    expect(await verifyWebhook({ rawBody, signature: sign(rawBody), secret: SECRET })).toEqual(removed);
    expect(await verifyWebhook({ rawBody: Buffer.from(rawBody), signature: sign(rawBody), secret: SECRET })).toEqual(
      removed,
    );
  });

  it('aceita o segredo antigo durante a troca', async () => {
    const rawBody = JSON.stringify(removed);
    const event = await verifyWebhook({ rawBody, signature: sign(rawBody), secret: ['whsec_novo', SECRET] });
    expect(event.id).toBe('evt-1');
  });

  it('recusa corpo alterado, outro segredo e assinatura ausente ou torta', async () => {
    const rawBody = JSON.stringify(removed);
    const tampered = rawBody.replace('user-1', 'user-2');
    expect(await codeOf(verifyWebhook({ rawBody: tampered, signature: sign(rawBody), secret: SECRET }))).toEqual([
      'invalid_signature',
      401,
    ]);
    expect(
      await codeOf(verifyWebhook({ rawBody, signature: sign(rawBody, 'outro'), secret: SECRET })),
    ).toEqual(['invalid_signature', 401]);
    expect(await codeOf(verifyWebhook({ rawBody, signature: 'sha256=abc', secret: SECRET }))).toEqual([
      'invalid_signature',
      401,
    ]);
    expect(await codeOf(verifyWebhook({ rawBody, signature: null, secret: SECRET }))).toEqual([
      'missing_signature',
      401,
    ]);
  });

  it.each([
    ['não é json', 'malformed'],
    ['null', 'malformed'],
    [JSON.stringify({ ...removed, id: undefined }), 'malformed'],
    [JSON.stringify({ ...removed, data: { organizationId: 'org-1' } }), 'malformed'],
    [JSON.stringify({ ...removed, type: 'organization.member.role.changed' }), 'malformed'],
    [JSON.stringify({ ...removed, type: 'outro.evento' }), 'unknown_type'],
  ])('assinado mas inválido: %s', async (rawBody, code) => {
    expect(await codeOf(verifyWebhook({ rawBody, signature: sign(rawBody), secret: SECRET }))).toEqual([code, 400]);
  });

  it('segredo vazio é erro de configuração, não de assinatura', async () => {
    await expect(verifyWebhook({ rawBody: '{}', signature: sign('{}', ''), secret: '' })).rejects.toThrow(/segredo/);
  });
});
