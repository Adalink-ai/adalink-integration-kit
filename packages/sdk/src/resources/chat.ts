import type { CallOptions, HttpTransport } from '../http.js';
import { parseSse } from '../sse.js';

/** Trecho de texto de uma mensagem com partes. */
export interface ChatTextPart {
  type: 'text';
  text: string;
}

/** Imagem: `data:` URL (PNG, JPEG, WEBP, GIF) ou URL `https://` pública. */
export interface ChatImagePart {
  type: 'image_url';
  image_url: { url: string };
}

/** PDF em `data:application/pdf;base64,...`. */
export interface ChatFilePart {
  type: 'file';
  /** Os bytes, ou o id de um documento que já está na plataforma. */
  file:
    | { filename?: string; file_data: string; file_id?: never }
    | { file_id: string; filename?: never; file_data?: never };
}

export type ChatContentPart = ChatTextPart | ChatImagePart | ChatFilePart;

/** Chamada que o modelo pediu e o app executa. `arguments` é JSON em texto. */
export interface ChatToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ChatSystemMessage {
  role: 'system';
  content: string;
}

export interface ChatUserMessage {
  role: 'user';
  /**
   * Texto, ou partes com imagem e PDF. A plataforma só aceita imagem e PDF na
   * ÚLTIMA mensagem: até 5 de cada, 5 MB por imagem, 10 MB por PDF e 12 MB no
   * total. Monte com `imagePart` e `pdfPart`.
   */
  content: string | ChatContentPart[];
}

export interface ChatAssistantMessage {
  role: 'assistant';
  /** `null` quando o turno só trouxe `tool_calls`. */
  content: string | null;
  tool_calls?: ChatToolCall[];
}

/** Resultado de uma ferramenta do app, um por `tool_call`. */
export interface ChatToolMessage {
  role: 'tool';
  tool_call_id: string;
  content: string;
}

export type ChatMessage = ChatSystemMessage | ChatUserMessage | ChatAssistantMessage | ChatToolMessage;

/** JSON Schema, no formato que o provedor aceita (até 32 KB). */
export type JsonSchema = Record<string, unknown>;

export type ChatResponseFormat =
  | { type: 'text' }
  | { type: 'json_object' }
  | { type: 'json_schema'; json_schema: { name: string; description?: string; schema: JsonSchema; strict?: boolean } };

/** Ferramenta executada pelo app. Até 64 por chamada, 32 KB somadas. */
export interface ChatTool {
  type: 'function';
  function: { name: string; description?: string; parameters?: JsonSchema; strict?: boolean };
}

export type ChatToolChoice = 'auto' | 'none' | 'required' | { type: 'function'; function: { name: string } };

/** `model` de um especialista do Adaflow. */
export type AssistantModel = `assistant:${string}`;

export interface ChatParams {
  /**
   * `assistant:<uuid>` para conversar com um especialista (skills, conectores,
   * tools MCP e governança do especialista valem; a base de conhecimento é
   * consultada quando ele está com RAG ligado).
   *
   * Id do catálogo (ex.: `anthropic/claude-haiku-4.5`) ainda funciona, mas está
   * obsoleto: modelo direto passa pelo `@adaflow/router-sdk`.
   */
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /**
   * UUID de conversa para histórico server-side. Nos turnos seguintes envie o
   * `chatId` retornado (pode ser diferente do enviado — isolamento de tenant)
   * e apenas a mensagem nova.
   */
  chatId?: string;
  /**
   * Só no `stream()`: pede o chunk final com `choices: []` e o `usage` do turno
   * antes do `[DONE]` (`stream_options.include_usage`). Ignorado no `create()`,
   * que já traz `usage` na resposta.
   */
  includeUsage?: boolean;
  /**
   * Formato da resposta. Com `json_schema` a plataforma valida o JSON e falha
   * com `structured_output_invalid` fora do formato. Para receber o objeto já
   * lido, use `createObject()`.
   */
  responseFormat?: ChatResponseFormat;
  /**
   * Ferramentas que o APP executa. Só com modelo do catálogo e sem `chatId`:
   * com `assistant:<uuid>` as ferramentas são as do especialista.
   * @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`.
   */
  tools?: ChatTool[];
  /** @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`. */
  toolChoice?: ChatToolChoice;
  /**
   * `false` limita a uma chamada de ferramenta por resposta.
   * @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`.
   */
  parallelToolCalls?: boolean;
  /**
   * Marca do app na mensagem (até 16 pares; chave até 64 e valor até 512
   * caracteres). Não entra no prompt.
   */
  metadata?: Record<string, string>;
}

export interface ChatObjectParams extends Omit<ChatParams, 'responseFormat' | 'tools' | 'toolChoice' | 'parallelToolCalls' | 'includeUsage'> {
  /** Nome do formato: letras, números, `_` ou `-`, até 64 caracteres. */
  name: string;
  schema: JsonSchema;
}

export interface ChatUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ChatCompletion {
  id: string;
  object: string;
  choices: Array<{
    index: number;
    message: { role: string; content: string | null; tool_calls?: ChatToolCall[] };
    /** `length` = truncado por `maxTokens`; `tool_calls` = o app precisa executar ferramentas. */
    finish_reason: string | null;
  }>;
  /** Omitido quando o provider não informou os tokens — nunca vem zerado. */
  usage?: ChatUsage;
}

/** Pedaço de uma chamada no stream: junte os `arguments` pelo `index`. */
export interface ChatToolCallDelta {
  index: number;
  id?: string;
  type?: 'function';
  function?: { name?: string; arguments?: string };
}

export interface ChatCompletionChunk {
  id: string;
  object: string;
  /** Vazio no chunk final de `usage` (quando `includeUsage: true`). */
  choices: Array<{
    index: number;
    delta: { role?: string; content?: string | null; tool_calls?: ChatToolCallDelta[] };
    finish_reason: string | null;
  }>;
  usage?: ChatUsage;
}

export interface ChatResult {
  completion: ChatCompletion;
  /** Conteúdo da primeira choice — atalho para o caso comum. */
  content: string;
  /** Chamadas de ferramenta pedidas pelo modelo; vazio quando não há. */
  toolCalls: ChatToolCall[];
  /** Id efetivo da conversa (header x-chat-id) — persista para o próximo turno. */
  chatId?: string;
}

export interface ChatObjectResult<T> {
  /** Objeto já lido do JSON que a plataforma validou contra o schema. */
  data: T;
  completion: ChatCompletion;
  chatId?: string;
}

/** A resposta terminou sem um JSON completo (cortada, filtrada ou ilegível). */
export class ChatObjectError extends Error {
  readonly code: 'truncated' | 'content_filter' | 'invalid_json';

  constructor(code: ChatObjectError['code'], message: string) {
    super(message);
    this.name = 'ChatObjectError';
    this.code = code;
  }
}

export interface ChatStream extends AsyncIterable<ChatCompletionChunk> {
  /** Id efetivo da conversa (header x-chat-id) — persista para o próximo turno. */
  chatId?: string;
}

function toBase64(data: Uint8Array | ArrayBuffer): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = '';
  // Em blocos: espalhar o arquivo inteiro num só fromCharCode estoura a pilha.
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Parte de PDF para a última mensagem `user`. */
export function pdfPart(data: Uint8Array | ArrayBuffer, filename?: string): ChatFilePart {
  return {
    type: 'file',
    file: { ...(filename ? { filename } : {}), file_data: `data:application/pdf;base64,${toBase64(data)}` },
  };
}

/** Documento já enviado à plataforma, sem reenviar os bytes. Pede o escopo `knowledge`. */
export function documentPart(documentId: string): ChatFilePart {
  return { type: 'file', file: { file_id: documentId } };
}

/** Parte de imagem a partir dos bytes (`contentType`, ex.: `image/png`) ou de uma URL `https://`. */
export function imagePart(source: string | { data: Uint8Array | ArrayBuffer; contentType: string }): ChatImagePart {
  const url =
    typeof source === 'string' ? source : `data:${source.contentType};base64,${toBase64(source.data)}`;
  return { type: 'image_url', image_url: { url } };
}

const CHAT_PATH = '/v1/openai/chat/completions';

function toBody(params: ChatParams, stream: boolean): Record<string, unknown> {
  return {
    model: params.model,
    messages: params.messages,
    temperature: params.temperature,
    max_tokens: params.maxTokens,
    chat_id: params.chatId,
    stream,
    stream_options: stream && params.includeUsage ? { include_usage: true } : undefined,
    response_format: params.responseFormat,
    tools: params.tools,
    tool_choice: params.toolChoice,
    parallel_tool_calls: params.parallelToolCalls,
    metadata: params.metadata,
  };
}

/**
 * Conversa com especialistas (`assistant:<uuid>`), pela API `/v1/openai`.
 *
 * Modelo do catálogo ainda funciona aqui, mas está obsoleto: use o
 * `@adaflow/router-sdk`. O editor avisa quando o tipo de `model` não é
 * `assistant:...`; se o seu valor vem de uma `string` comum, tipe como
 * `AssistantModel`.
 *
 * Aceita texto, imagem e PDF, saída estruturada e ferramentas do app. PDF,
 * imagem por URL e `tools` dependem da versão da plataforma: num ambiente
 * anterior a ela a chamada responde 400, nunca é ignorada em silêncio.
 */
export class ChatResource {
  constructor(private readonly http: HttpTransport) {}

  /** Resposta inteira de um especialista. */
  create(params: ChatParams & { model: AssistantModel }, options?: CallOptions): Promise<ChatResult>;
  /** @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`. */
  create(params: ChatParams, options?: CallOptions): Promise<ChatResult>;
  async create(params: ChatParams, options?: CallOptions): Promise<ChatResult> {
    const res = await this.http.request(CHAT_PATH, {
      ...options,
      method: 'POST',
      body: toBody(params, false),
    });
    const completion = (await res.json()) as ChatCompletion;
    const message = completion.choices[0]?.message;
    return {
      completion,
      content: message?.content ?? '',
      toolCalls: message?.tool_calls ?? [],
      chatId: res.headers.get('x-chat-id') ?? undefined,
    };
  }

  /**
   * Completion que devolve um objeto no formato do `schema`. A plataforma
   * valida o JSON; resposta cortada por `maxTokens` ou filtrada chega sem
   * validação, e por isso vira `ChatObjectError` em vez de dado parcial.
   */
  createObject<T>(params: ChatObjectParams & { model: AssistantModel }, options?: CallOptions): Promise<ChatObjectResult<T>>;
  /** @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`. */
  createObject<T>(params: ChatObjectParams, options?: CallOptions): Promise<ChatObjectResult<T>>;
  async createObject<T>(params: ChatObjectParams, options?: CallOptions): Promise<ChatObjectResult<T>> {
    const { name, schema, ...rest } = params;
    const { completion, content, chatId } = await this.create(
      { ...rest, responseFormat: { type: 'json_schema', json_schema: { name, schema } } },
      options,
    );
    const reason = completion.choices[0]?.finish_reason;
    if (reason === 'length') {
      throw new ChatObjectError('truncated', 'A resposta foi cortada antes de o JSON terminar: aumente maxTokens.');
    }
    if (reason === 'content_filter') {
      throw new ChatObjectError('content_filter', 'O provedor filtrou a resposta.');
    }
    try {
      return { data: JSON.parse(content) as T, completion, chatId };
    } catch {
      throw new ChatObjectError('invalid_json', 'A resposta não é um JSON válido.');
    }
  }

  /** Resposta de um especialista em streaming: itere os chunks; termina no `[DONE]`. */
  stream(params: ChatParams & { model: AssistantModel }, options?: CallOptions): Promise<ChatStream>;
  /** @deprecated Modelo direto passa pelo Adalink AI Router: use `@adaflow/router-sdk`. */
  stream(params: ChatParams, options?: CallOptions): Promise<ChatStream>;
  async stream(params: ChatParams, options?: CallOptions): Promise<ChatStream> {
    const res = await this.http.request(CHAT_PATH, {
      ...options,
      method: 'POST',
      body: toBody(params, true),
      stream: true,
    });
    const chatId = res.headers.get('x-chat-id') ?? undefined;

    async function* iterate(): AsyncGenerator<ChatCompletionChunk> {
      for await (const payload of parseSse(res)) {
        if (payload === '[DONE]') return;
        yield JSON.parse(payload) as ChatCompletionChunk;
      }
    }

    const stream = iterate() as AsyncGenerator<ChatCompletionChunk> & { chatId?: string };
    stream.chatId = chatId;
    return stream;
  }

  /**
   * Modelos do catálogo curado, no shape OpenAI.
   * @deprecated Use `router.models.list()` do `@adaflow/router-sdk`.
   */
  async models(options?: CallOptions): Promise<Array<{ id: string; object: string; owned_by: string }>> {
    const body = await this.http.requestJson<{ data: Array<{ id: string; object: string; owned_by: string }> }>(
      '/v1/openai/models',
      options,
    );
    return body.data;
  }
}
