import { describe, expect, it, vi } from 'vitest';
import { HttpTransport } from './http.js';
import { ChatObjectError, ChatResource, imagePart, pdfPart } from './resources/chat.js';

function sseResponse(events: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`data: ${event}\n\n`));
      controller.close();
    },
  });
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream', 'x-chat-id': 'chat-efetivo' },
  });
}

function chatWith(response: Response) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => response);
  const chat = new ChatResource(
    new HttpTransport({ appToken: 'token', fetch: fetchMock as unknown as typeof fetch }),
  );
  const sentBody = () => JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
  return { chat, sentBody };
}

describe('ChatResource.stream — include_usage', () => {
  it('envia stream_options.include_usage e entrega o chunk final de usage', async () => {
    const usage = { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 };
    const { chat, sentBody } = chatWith(
      sseResponse([
        JSON.stringify({ id: 'c', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { content: 'oi' }, finish_reason: 'stop' }] }),
        JSON.stringify({ id: 'c', object: 'chat.completion.chunk', choices: [], usage }),
        '[DONE]',
      ]),
    );

    const stream = await chat.stream({
      model: 'anthropic/claude-haiku-4.5',
      messages: [{ role: 'user', content: 'oi' }],
      includeUsage: true,
    });
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);

    expect(sentBody()).toMatchObject({ stream: true, stream_options: { include_usage: true } });
    expect(chunks.at(-1)).toMatchObject({ choices: [], usage });
    expect(stream.chatId).toBe('chat-efetivo');
  });

  it('sem includeUsage, não envia stream_options', async () => {
    const { chat, sentBody } = chatWith(sseResponse(['[DONE]']));

    const stream = await chat.stream({
      model: 'anthropic/claude-haiku-4.5',
      messages: [{ role: 'user', content: 'oi' }],
    });
    for await (const _ of stream) {
      // drena
    }

    expect(sentBody()).not.toHaveProperty('stream_options');
  });

  it('create() nunca envia stream_options, mesmo com includeUsage', async () => {
    const { chat, sentBody } = chatWith(
      Response.json({ id: 'c', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }] }),
    );

    const result = await chat.create({
      model: 'anthropic/claude-haiku-4.5',
      messages: [{ role: 'user', content: 'oi' }],
      includeUsage: true,
    });

    expect(result.content).toBe('ok');
    expect(sentBody()).toMatchObject({ stream: false });
    expect(sentBody()).not.toHaveProperty('stream_options');
  });
});

function completionResponse(message: Record<string, unknown>, finishReason = 'stop'): Response {
  return Response.json(
    { id: 'c', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', ...message }, finish_reason: finishReason }] },
    { headers: { 'x-chat-id': 'chat-efetivo' } },
  );
}

const objectParams = {
  model: 'anthropic/claude-haiku-4.5',
  messages: [{ role: 'user' as const, content: 'extraia' }],
  name: 'documento',
  schema: { type: 'object', properties: { vence: { type: 'string' } }, required: ['vence'] },
};

describe('ChatResource: partes, formato e ferramentas', () => {
  it('manda PDF e imagem no contrato da plataforma', async () => {
    const { chat, sentBody } = chatWith(completionResponse({ content: 'ok' }));
    await chat.create({
      model: 'anthropic/claude-haiku-4.5',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'leia' },
            pdfPart(new TextEncoder().encode('%PDF-1.7'), 'alvara.pdf'),
            imagePart({ data: new Uint8Array([1, 2, 3]), contentType: 'image/png' }),
            imagePart('https://exemplo.com/a.png'),
          ],
        },
      ],
    });
    expect(sentBody().messages[0].content).toEqual([
      { type: 'text', text: 'leia' },
      { type: 'file', file: { filename: 'alvara.pdf', file_data: 'data:application/pdf;base64,JVBERi0xLjc=' } },
      { type: 'image_url', image_url: { url: 'data:image/png;base64,AQID' } },
      { type: 'image_url', image_url: { url: 'https://exemplo.com/a.png' } },
    ]);
  });

  it('codifica arquivo grande sem estourar a pilha', () => {
    const data = new Uint8Array(1_000_003).fill(7);
    expect(pdfPart(data).file.file_data).toBe(`data:application/pdf;base64,${Buffer.from(data).toString('base64')}`);
  });

  it('traduz ferramentas e devolve as chamadas pedidas', async () => {
    const call = { id: 't1', type: 'function', function: { name: 'buscar', arguments: '{"n":1}' } };
    const { chat, sentBody } = chatWith(completionResponse({ content: null, tool_calls: [call] }, 'tool_calls'));
    const tools = [{ type: 'function' as const, function: { name: 'buscar' } }];
    const result = await chat.create({
      model: 'anthropic/claude-haiku-4.5',
      messages: [{ role: 'user', content: 'oi' }],
      tools,
      toolChoice: 'required',
      parallelToolCalls: false,
      metadata: { origem: 'teste' },
    });
    expect(result.content).toBe('');
    expect(result.toolCalls).toEqual([call]);
    expect(sentBody()).toMatchObject({
      tools,
      tool_choice: 'required',
      parallel_tool_calls: false,
      metadata: { origem: 'teste' },
    });
  });

  it('sem os campos novos, o corpo continua o de antes', async () => {
    const { chat, sentBody } = chatWith(completionResponse({ content: 'oi' }));
    const result = await chat.create({ model: 'm', messages: [{ role: 'user', content: 'oi' }] });
    expect(sentBody()).toEqual({ model: 'm', messages: [{ role: 'user', content: 'oi' }], stream: false });
    expect(result.toolCalls).toEqual([]);
  });

  it('createObject pede json_schema e devolve o objeto', async () => {
    const { chat, sentBody } = chatWith(completionResponse({ content: '{"vence":"2027-01-10"}' }));
    const result = await chat.createObject<{ vence: string }>(objectParams);
    expect(result.data.vence).toBe('2027-01-10');
    expect(result.chatId).toBe('chat-efetivo');
    expect(sentBody()).toEqual({
      model: objectParams.model,
      messages: objectParams.messages,
      stream: false,
      response_format: { type: 'json_schema', json_schema: { name: 'documento', schema: objectParams.schema } },
    });
  });

  it.each([
    ['length', '{"vence":"2027"}', 'truncated'],
    ['content_filter', '{}', 'content_filter'],
    ['stop', 'não é json', 'invalid_json'],
  ])('createObject com finish_reason %s não devolve dado parcial', async (reason, content, code) => {
    const { chat } = chatWith(completionResponse({ content }, reason));
    const err = await chat.createObject(objectParams).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ChatObjectError);
    expect((err as ChatObjectError).code).toBe(code);
  });
});

describe('ChatResource — especialista e modelo direto', () => {
  const answer = () => new Response(JSON.stringify({ id: 'c', object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: 'oi' }, finish_reason: 'stop' }] }));

  it.each(['assistant:0198c9a1-0000-7000-8000-000000000001', 'anthropic/claude-haiku-4.5'])(
    'continua atendendo %s, mesmo com o modelo direto obsoleto',
    async (model) => {
      const { chat, sentBody } = chatWith(answer());
      const result = await chat.create({ model, messages: [{ role: 'user', content: 'oi' }] });
      expect(result.content).toBe('oi');
      expect(sentBody().model).toBe(model);
    },
  );
});
