> **Fonte:** espelho de `adalink-platform/docs/OPENAI-COMPAT.md` (branch `homolog`). Mudanças de contrato nascem lá.

# API OpenAI-compatible (`/v1/openai/*`)

A Adalink expõe uma superfície **compatível com a API da OpenAI** para integrações
externas (SDKs oficiais, LibreChat, n8n, LangChain, etc.) e para a API pública
whitelabel. Qualquer cliente OpenAI funciona trocando apenas **baseURL + API key**.

- **Base URL**: `https://<gateway>/v1/openai` (produção: `https://adalink-api-gateway.onrender.com/v1/openai`)
- **Endpoints**: `POST /chat/completions` (stream e não-stream) e `GET /models`
- **Inferência**: sempre via **Vercel AI Gateway** com a chave da plataforma
  (env `AI_GATEWAY_API_KEY`) ou BYO-LLM da organização — a chave de provider
  **nunca** transita no request.
- **Billing e governança valem integralmente**: todo turno passa por saldo de
  créditos, model-policy da org e allowlist por centro de custo, e emite
  `usage.recorded` para débito na wallet (fonte `GATEWAY` debita; `BYO` não).

## Autenticação

| Método | Como | Uso |
|---|---|---|
| **Bearer com app token** | `Authorization: Bearer <app-token>` | O caminho para SDKs OpenAI: a "API key" do SDK é um app token da Adalink (criado em `POST /v1/gateway/app-tokens`). Aceito **somente** no prefixo `/v1/openai` — um Bearer sem estrutura de JWT é validado como app token (mesma validação criptográfica, cache e rate-limit do `x-ada-token`). |
| **`x-ada-token`** | header `x-ada-token: <app-token>` | Continua aceito, para clientes que já usam o padrão da plataforma. |
| **Bearer JWT** | `Authorization: Bearer <jwt>` | JWT de usuário (Better Auth) também funciona no prefixo. |

Erros de autenticação respondem no envelope OpenAI:

```json
{ "error": { "message": "Chave de API inválida ou expirada. Use um app token da Adalink como Bearer ou no header x-ada-token.", "type": "invalid_request_error", "code": "invalid_api_key" } }
```

Rate-limit de app token **preserva o 429** (`type: rate_limit_error`,
`code: rate_limit_exceeded`) para o SDK aplicar backoff/retry — nunca é
mascarado como 401. JWT sem organização preserva o 403 (`request_forbidden`).

### Escopo por rota

| Rota | Escopos aceitos |
|---|---|
| `POST /chat/completions` | `write`, `router:invoke` |
| `GET /models` | `read`, `router:invoke`, `router:models:read` |
| `GET /turns/:id/stream` | `read`, `router:invoke` |
| `POST /turns/:id/cancel` | `write`, `router:invoke` |

**Qualquer UM** dos escopos listados basta, e a chave com o escopo `all` passa em
todas. Chave emitida pelo console do **Adalink AI Router** (ADR-0053) nasce com
`router:invoke` — que executa e lista — ou com `router:models:read`, que **lista,
não executa**: nela `GET /models` responde 200 e `POST /chat/completions` responde
403 com `code: permission_denied`.

A recusa por escopo pode vir de **duas camadas**, e o código é diferente em cada
uma — trate os dois:

| Camada | Quando | Status e `code` |
|---|---|---|
| API Gateway | JWT de credencial restrita (claim `client`): a rota pedida está fora da allowlist dos escopos dele, e o escopo só chega downstream como `read`/`write` | 403 `SCOPE_REQUIRED` (`error: scope_required`), **corpo próprio do gateway, fora do envelope OpenAI** |
| chat-service (`/v1/openai/*`) | app token / `x-ada-token` / chave do Router: os escopos chegam **crus** até a rota, e nenhum deles está na lista acima | 403 `permission_denied` no envelope OpenAI |

## Semântica do `model` (dual)

| Valor | Comportamento |
|---|---|
| `<gatewayId>` do catálogo curado (ex.: `anthropic/claude-sonnet-4.6`) | **Passthrough sem especialista**: sem prompt de especialista, sem RAG/skills. Governança, saldo e billing valem normalmente. |
| `assistant:<uuid>` | Conversa com o **especialista** da organização (skills, conectores e gate de aprovação valem); o modelo pinado do especialista é autoritativo. A base de conhecimento entra quando o especialista tem **Base de conhecimento** ligada (`ragEnabled`), como no chat da plataforma. Visibilidade validada (especialista de outra org → `model_not_found`). |
| Desconhecido | `404` com `code: model_not_found`. |

`GET /v1/openai/models` lista o catálogo curado no shape OpenAI
(`{object:'list', data:[{id, object:'model', owned_by:'adalink'}]}`).

> **M1**: `assistant:<slug>` não é suportado (apenas UUID) e os especialistas
> não aparecem em `GET /models` — obtenha o UUID em `GET /v1/specialists`.

> **Ferramentas da interface do chat.** O cliente desta rota recebe só texto,
> então as ferramentas que dependem da tela do chat da plataforma não são
> oferecidas ao modelo: formulário de pergunta ao usuário (`ask_user`), estúdio
> de imagem (`image_brief`), exibição e download de página de documento
> (`show_page_image`, `download_page`), sugestões no editor
> (`request_suggestions`), card de salvar habilidade (`propose_skill`) e o
> botão de autorizar integração. Antes, uma chamada a `ask_user` encerrava o
> turno com `content` vazio.

## Extensão `chat_id` — histórico server-side

Sem `chat_id`, a API é **stateless**: `messages[]` do request é a fonte da
verdade do turno (uma conversa interna é criada mesmo assim, para billing e
auditoria). Com `chat_id`, o backend guarda e reidrata o histórico:

- Envie o UUID no campo `chat_id` do body **ou** no header `x-chat-id`
  (body prevalece).
- Primeira chamada cria a conversa com esse id; as seguintes **reidratam o
  histórico server-side** — o cliente pode mandar só a mensagem nova.
- Isolamento de tenant: se o id pertence a outro usuário/organização, uma
  conversa **nova** é criada com id próprio (nunca há vazamento). O id efetivo
  volta sempre no header `x-chat-id` da resposta e no `id` do completion
  (`chatcmpl-<uuid>`) — compare com o enviado para detectar reatribuição.
- Funciona também no modo `assistant:` (vira a conversa daquele especialista).

## Request (subset M1)

```json
{
  "model": "anthropic/claude-sonnet-4.6",
  "messages": [
    { "role": "system", "content": "Você é um analista financeiro." },
    { "role": "user", "content": "Resuma o fluxo de caixa do trimestre." }
  ],
  "stream": true,
  "temperature": 0.7,
  "max_tokens": 1024,
  "chat_id": "0197a3b2-1111-7222-8333-444455556666"
}
```

Campos aceitos: `model`, `messages` (roles `system`/`user`/`assistant`,
`content` string ou lista de partes, ver abaixo), `stream`, `stream_options`,
`temperature`, `max_tokens`, `n` (só `1`), `response_format` (ver "Saída
estruturada"), `chat_id`, `metadata`, `user` (ignorado). `metadata` segue o
contrato da OpenAI (até 16 pares texto, chave até 64 e valor até 512
caracteres; fora disso, 400) e não entra no prompt: vai no token de contexto
que o servidor MCP com `contextTokenEnabled` recebe em cada chamada de
ferramenta (ver [INTEGRATED-APPS-GUIDE.md](./INTEGRATED-APPS-GUIDE.md), "Token
de contexto nas chamadas MCP"). Também fica gravado na mensagem do usuário
daquele turno, em `metadata.appMetadata`, e volta em
`GET /v1/conversations/:id/messages`: é assim que o app marca uma mensagem
como "veio da agenda" ou "veio da voz" (seção 3.4 do guia).

**Campo fora dessa lista devolve 400**, com o nome do campo na mensagem e em
`error.param` (`code: unsupported_parameter`). Vale também para campo
desconhecido dentro de `stream_options`, `response_format`, das mensagens e das
partes de `content` (ex.: `messages[0].name`). Antes o campo era descartado em
silêncio, e o app não sabia que `tools` ou `top_p` nunca tinham sido aplicados.

```json
{
  "error": {
    "message": "Campo não suportado: tools. Remova-o da requisição.",
    "type": "invalid_request_error",
    "code": "unsupported_parameter",
    "param": "tools"
  }
}
```

### Saída estruturada (`response_format`)

`json_schema` faz a resposta final seguir o JSON Schema enviado. Funciona nos
dois modos do `model` e também em turno com ferramenta (`assistant:<uuid>`):
o especialista usa as ferramentas normalmente e só a resposta final fica
presa ao formato.

```json
{
  "model": "assistant:0197a3b2-1111-7222-8333-444455556666",
  "messages": [{ "role": "user", "content": "Resuma minha agenda de amanhã." }],
  "response_format": {
    "type": "json_schema",
    "json_schema": {
      "name": "agenda",
      "schema": {
        "type": "object",
        "properties": {
          "compromissos": { "type": "array", "items": { "type": "string" } },
          "primeiro_horario": { "type": "string" }
        },
        "required": ["compromissos", "primeiro_horario"],
        "additionalProperties": false
      }
    }
  }
}
```

| `type` | O que garante |
|---|---|
| `text` | Nada (padrão) |
| `json_object` | Um objeto JSON válido, sem schema |
| `json_schema` | JSON válido no `json_schema.schema` (até 32 KB) |

Como funciona:

- O schema vai ao provider como saída estruturada nativa e também numa
  instrução de sistema do turno, que não entra no histórico.
- **A resposta é validada.** Só o último bloco de texto do turno conta: o que
  o modelo escreve antes de chamar uma ferramenta fica de fora. Fora do
  formato, o turno falha com 500 `structured_output_invalid`, e repetir
  costuma resolver.
- Com `stream: true` o JSON chega **num chunk só**, no fim do turno, já
  validado. Os deltas intermediários não saem, porque o texto escrito antes de
  uma ferramenta ficaria grudado no JSON.
- `finish_reason: "length"` (ou `content_filter`) devolve o texto como veio,
  sem validar, como na OpenAI: o JSON pode estar cortado.
- `json_schema.strict` é aceito e não muda nada: a validação é sempre feita.
- Schema inválido (tipo desconhecido, `$ref` quebrado, nome fora de
  `^[a-zA-Z0-9_-]{1,64}$`) devolve 400 antes de abrir o turno.
- **Não se aplica ao `event_format: "ag-ui"`** (400): os eventos AG-UI são
  incrementais e não há como reter e validar o JSON sem quebrar o protocolo.
  Use `stream: false` ou o stream no formato OpenAI.
- Turno com saída estruturada não usa as rodadas de continuação: dois JSON
  emendados não formam um.

### Imagens na mensagem

`content` aceita a lista de partes do contrato OpenAI, com partes `text` e
`image_url`:

```json
{
  "model": "assistant:0197a3b2-1111-7222-8333-444455556666",
  "messages": [
    {
      "role": "user",
      "content": [
        { "type": "text", "text": "O que aparece nesta tela?" },
        { "type": "image_url", "image_url": { "url": "data:image/png;base64,iVBORw0KGgo..." } }
      ]
    }
  ]
}
```

Regras, todas com `400 invalid_request_error` e a mensagem da regra violada:

- imagem só em mensagem `user` e só na **última** mensagem do array (para
  manter imagens no histórico, use `chat_id`);
- só `data:` URL em base64; URL `http(s)` ainda não é aceita;
- PNG, JPEG, WEBP ou GIF, até 5 imagens por mensagem, 5 MB por imagem e
  **12 MB somando todas** (base64 infla o corpo em ~1/3 e o serviço aceita no
  máximo 25 MB de corpo; acima disso o request morre no body parser, com um
  `413` genérico que **não** passa pelo envelope `invalid_request_error`);
- até 20 partes por mensagem.

**O modelo é trocado quando não aceita imagem, e o `model` da resposta continua
sendo o que você pediu.** Se a requisição tem imagem e o modelo pedido (ou o
modelo do especialista) não tem suporte multimodal, a plataforma **coage** para
um modelo com visão (hoje Sonnet 4.6) em vez de recusar o turno: é invariante da
plataforma que imagem nunca roteia para modelo sem visão. O campo `model` da
resposta ecoa a string **pedida**, então pedir `openai/gpt-5.4-nano` com imagem
devolve `"model": "openai/gpt-5.4-nano"` e o consumo é o do modelo com visão que
efetivamente rodou. Para não pagar essa troca sem querer, peça um modelo com
visão quando enviar imagem.

### Imagens devolvidas por ferramentas MCP

Quando uma ferramenta MCP devolve imagem (parte `image` do `CallToolResult`,
por exemplo um print de tela), o modelo recebe a imagem como imagem, e não como
base64 em texto. Resultados só com texto chegam ao modelo como antes.

## Resposta

- **`stream: true`** — SSE com chunks `chat.completion.chunk`
  (`choices:[{delta:{content}}]`), `finish_reason` no último chunk e terminador
  `data: [DONE]`. Erros de negócio no meio do stream (ex.: saldo) chegam como
  chunk de erro antes do `[DONE]`.
- **`stream: false`** — objeto `chat.completion` com
  `choices[0].message.content`.

> **M1**: o campo `usage` do não-stream vem **zerado** (a contabilização de
> tokens acontece de forma assíncrona no fim do pipeline). O **débito de
> créditos acontece normalmente** — apenas o eco no JSON é placeholder;
> confira o consumo em `GET /v1/usage`.

## Stream AG-UI (`stream_options.event_format: "ag-ui"`)

Extensão Adalink para apps que mostram o que o agente está fazendo (cards de
ferramenta, progresso). Com `"stream": true` e
`"stream_options": { "event_format": "ag-ui" }`, o stream **inteiro** troca de
formato: em vez de `chat.completion.chunk`, cada linha `data:` traz um evento
do protocolo [AG-UI](https://docs.ag-ui.com). Não há `data: [DONE]`: o fim é o
`RUN_FINISHED` (ou o `RUN_ERROR`). Sem o campo, ou com `"openai"`, o stream é o
de sempre. Com `"stream": false` a chamada recebe 400.

| Evento | Quando | Campos |
|--------|--------|--------|
| `RUN_STARTED` | primeiro evento | `threadId` (= `x-chat-id`), `runId` (único por request) |
| `TEXT_MESSAGE_START` / `_CONTENT` / `_END` | texto do assistente | `messageId`, `role: "assistant"`, `delta` |
| `TOOL_CALL_START` | ferramenta começou | `toolCallId`, `toolCallName`, `parentMessageId` (mensagem anterior, quando houver) |
| `TOOL_CALL_ARGS` | argumentos (um ou mais deltas; juntos formam o JSON) | `toolCallId`, `delta` |
| `TOOL_CALL_END` | argumentos completos, execução no servidor | `toolCallId` |
| `TOOL_CALL_RESULT` | resultado | `toolCallId`, `messageId`, `role: "tool"`, `content` (string) |
| `CUSTOM` `approval_required` | ferramenta pausada esperando aprovação humana (entre `TOOL_CALL_END` e `TOOL_CALL_RESULT`) | `value`: `pendingActionId`, `toolCallId`, `toolName`, `serverName`, `summary`, `riskLevel`, `args`, `expiresAt` |
| `CUSTOM` `approval_resolved` | desfecho do pedido; o turno retoma | `value`: `pendingActionId`, `toolCallId`, `decision` (`approved`/`denied`/`expired`) |
| `RUN_FINISHED` | fim normal | `threadId`, `runId`, `result.finishReason` (`stop`/`length`/`content_filter`), `result.usage` quando o turno informa |
| `RUN_ERROR` | falha de negócio ou do provider (encerra) | `message` (pt-BR), `code` (ex.: `INSUFFICIENT_CREDITS`, `server_error`) |

- `toolCallId` é o mesmo do início ao resultado. Ferramentas MCP aparecem com
  o nome que o modelo vê: `mcp_<servidor>_<ferramenta>`.
- Erro de ferramenta não encerra o run: chega como `TOOL_CALL_RESULT` com
  `content` = `{"error": "<mensagem>"}` e o modelo segue o turno.
- `content` do resultado vem como texto (objeto serializado em JSON), limitado
  a 64 KB. Imagem devolvida por ferramenta MCP chega com o base64 trocado por
  um marcador; o modelo recebe a imagem normalmente.
- Fases internas, raciocínio e fontes não são emitidos.
- As ferramentas rodam no servidor. Os eventos são informativos: o cliente não
  devolve resultado de ferramenta.
- `stream_options.include_usage` **não se aplica** ao `ag-ui`: não existe chunk
  extra de `usage` (aquilo é do contrato OpenAI). O consumo do turno, quando o
  pipeline informa, vem sempre em `RUN_FINISHED.result.usage`. Mandar o campo
  junto do `event_format: "ag-ui"` é aceito e ignorado.

```bash
curl -N https://<gateway>/v1/openai/chat/completions \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"model":"assistant:<uuid>","stream":true,
       "stream_options":{"event_format":"ag-ui"},
       "messages":[{"role":"user","content":"Preencha o cadastro"}]}'
# data: {"type":"RUN_STARTED","threadId":"0197...","runId":"0197..."}
# data: {"type":"TOOL_CALL_START","toolCallId":"call_1","toolCallName":"mcp_elos_preencher"}
# data: {"type":"TOOL_CALL_ARGS","toolCallId":"call_1","delta":"{\"campo\":\"nome\"}"}
# data: {"type":"TOOL_CALL_END","toolCallId":"call_1"}
# data: {"type":"TOOL_CALL_RESULT","messageId":"toolresult_call_1","toolCallId":"call_1","role":"tool","content":"{\"ok\":true}"}
# data: {"type":"TEXT_MESSAGE_START","messageId":"msg_0197..._1","role":"assistant"}
# data: {"type":"TEXT_MESSAGE_CONTENT","messageId":"msg_0197..._1","delta":"Pronto."}
# data: {"type":"TEXT_MESSAGE_END","messageId":"msg_0197..._1"}
# data: {"type":"RUN_FINISHED","threadId":"0197...","runId":"0197...","result":{"finishReason":"stop"}}
```

### Aprovação de ferramenta no meio do turno

Servidor MCP com política de aprovação (`PUT /v1/org-settings/mcp-servers/:id/approval-policy`,
`ALL_TOOLS` ou `LISTED_TOOLS`) faz a ferramenta **pausar o turno** antes de rodar:

1. O stream manda `TOOL_CALL_START`/`ARGS`/`END` e, em seguida,
   `CUSTOM` `approval_required` com o `pendingActionId`, o resumo e os
   argumentos que a ferramenta vai receber.
2. O app mostra o pedido e chama, com o mesmo token do usuário,
   `POST /v1/pending-actions/{pendingActionId}/approve` ou `/deny`. Só quem
   pediu (ou um ADMIN da organização) decide.
3. Em até ~1,5 s o turno retoma: chega `CUSTOM` `approval_resolved` e depois o
   `TOOL_CALL_RESULT`.
   - **Aprovada:** a ferramenta roda uma única vez, com os argumentos que o
     usuário viu, e o agente continua o mesmo turno com o resultado.
   - **Recusada:** o resultado diz que a ação não foi executada
     (`{"status":"denied","executed":false,...}`) e o agente segue sem ela.
4. Sem decisão em 10 minutos (`CHAT_MCP_APPROVAL_WAIT_MS`), o pedido expira:
   `decision: "expired"` e a ação não roda. Cancelar o turno também expira o
   pedido.

Enquanto espera, o pedido é reenviado internamente a cada 30 s para o turno
não ser cortado por inatividade; o stream AG-UI entrega o `approval_required`
uma vez só.

A aprovação no meio do turno existe **só no stream AG-UI**, porque é o único
formato que tem como mostrar o pedido. No formato OpenAI, no `stream: false` e
no chat web, a ferramenta com aprovação não roda: o modelo recebe
`{"status":"approval_unavailable","executed":false}` e avisa o usuário.

```bash
# data: {"type":"TOOL_CALL_END","toolCallId":"call_1"}
# data: {"type":"CUSTOM","name":"approval_required","value":{"pendingActionId":"0199...","toolCallId":"call_1","toolName":"mcp_elos_criar_pedido","serverName":"elos","summary":"elos: criar_pedido","riskLevel":"DATA_WRITE","args":{"cliente":"ACME"},"expiresAt":"2026-10-11T12:15:00.000Z"}}
curl -X POST https://<gateway>/v1/pending-actions/0199.../approve -H "Authorization: Bearer $TOKEN"
# data: {"type":"CUSTOM","name":"approval_resolved","value":{"pendingActionId":"0199...","toolCallId":"call_1","decision":"approved"}}
# data: {"type":"TOOL_CALL_RESULT","toolCallId":"call_1","role":"tool","content":"{\"pedido\":42}"}
```

## Turno retomável (`stream_options.resumable: true`)

Extensão Adalink para turnos longos (PRD Adaflow para o Elos, R6). Sem o campo,
nada muda: fechar a conexão cancela o turno, como hoje.

Com `"stream_options": {"resumable": true}` (exige `stream: true`, vale para os
dois formatos):

- O turno deixa de depender da conexão. **Fechar a aba ou cair a rede não
  cancela**: o modelo e as ferramentas seguem até o fim.
- O id do turno volta no header `x-turn-id`. No AG-UI ele também é o `runId`
  do `RUN_STARTED`, então o cliente AG-UI já o tem no primeiro evento.
- Cada evento SSE ganha `id:` (formato `<ms>-<seq>`). Guarde o último recebido.
- O log do turno fica disponível enquanto ele corre e por **10 minutos** depois.

| Ação | Rota | Resposta |
|------|------|----------|
| Reconectar | `GET /v1/openai/turns/{turnId}/stream` com `Last-Event-ID: <último id>` (ou `?last_event_id=`) | SSE no formato do turno com os eventos que faltaram, depois acompanha até o fim. Sem o id, desde o começo |
| Parar | `POST /v1/openai/turns/{turnId}/cancel` | `202 {"turn_id","status"}`: `cancelling`, ou o desfecho se o turno já acabou (idempotente) |

- **Parar** aborta o modelo e as ferramentas em qualquer instância. Quem está
  conectado recebe o fechamento do formato em até 2 s: `RUN_FINISHED` (com
  `result.finishReason: "cancelled"` quando o fechamento precisou ser forçado)
  ou `data: [DONE]`. A resposta parcial de um turno parado **não** é gravada
  no histórico da conversa.
- Turno de outra pessoa, ou expirado: `404`. `Last-Event-ID` fora do formato:
  `400`.
- Se a instância que rodava o turno cair (deploy), quem reconecta recebe
  `RUN_ERROR` com `code: "TURN_LOST"` (no formato OpenAI, o envelope de erro
  com o mesmo `code` seguido de `[DONE]`). Envie a mensagem de novo.
- Sem o header `x-turn-id` na resposta, o log estava indisponível: o turno
  rodou como um turno comum, preso à conexão.
- O gateway repassa `x-chat-id` e `x-turn-id` também no SSE e os expõe ao
  navegador (CORS).

```bash
# 1. Abre o turno
curl -N -D - https://<gateway>/v1/openai/chat/completions \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{"model":"assistant:<uuid>","stream":true,
       "stream_options":{"event_format":"ag-ui","resumable":true},
       "messages":[{"role":"user","content":"Analise a planilha inteira"}]}'
# x-turn-id: 0197...
# id: 1760150000000-0
# data: {"type":"RUN_STARTED","threadId":"0197...","runId":"0197..."}
# ... (conexão cai)

# 2. Reconecta de onde parou
curl -N https://<gateway>/v1/openai/turns/0197.../stream \
  -H "Authorization: Bearer $TOKEN" -H "Last-Event-ID: 1760150000000-7"

# 3. Botão parar
curl -X POST https://<gateway>/v1/openai/turns/0197.../cancel -H "Authorization: Bearer $TOKEN"
# {"turn_id":"0197...","status":"cancelling"}
```

## Erros (envelope OpenAI)

| Situação | Status | `code` |
|---|---|---|
| Credencial inválida/expirada | 401 | `invalid_api_key` |
| Modelo/assistant desconhecido ou invisível | 404 | `model_not_found` |
| Saldo de créditos insuficiente | 429 | `insufficient_quota` |
| Modelo bloqueado pela allowlist do centro de custo | 403 | `model_blocked` |
| Rate-limit de app token | 429 | `rate_limit_exceeded` |
| Usuário sem organização | 403 | `request_forbidden` |
| Credencial sem o escopo que a rota exige (ver "Escopo por rota") | 403 | `permission_denied` |
| `chat_id` de uma conversa em que o requisitante não pode escrever | 403 | `CONVERSATION_WRITE_DENIED` |
| Projeto sem permissão de acesso | 403 | `PROJECT_FORBIDDEN` |
| Resposta interrompida por inatividade (`stream: false`) | 500 | `STREAM_IDLE_TIMEOUT` |
| Campo fora do contrato (nome em `error.param`) | 400 | `unsupported_parameter` |
| Resposta fora do `response_format` pedido | 500 | `structured_output_invalid` |

Quando a resposta é interrompida depois de alguma ferramenta já ter executado
(por exemplo, um arquivo movido no Drive), o 500 sai com o cabeçalho
`x-should-retry: false`. Os SDKs oficiais da OpenAI respeitam esse cabeçalho e
não repetem a requisição. Cliente que não o lê (HTTP node do n8n, wrapper de
retry próprio) **não deve repetir** um 500 com `code: STREAM_IDLE_TIMEOUT`:
repetir refaz a ação. Saldo insuficiente (429), modelo bloqueado (403) e
visão não suportada também saem com o cabeçalho, porque repetir não resolve.
A queda do provider no meio da resposta não leva o cabeçalho: ali repetir é a
saída esperada.

## Exemplos

### curl

```bash
curl https://<gateway>/v1/openai/chat/completions \
  -H "Authorization: Bearer $ADALINK_APP_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"model":"anthropic/claude-sonnet-4.6","messages":[{"role":"user","content":"Olá!"}]}'
```

### SDK OpenAI (Python)

```python
from openai import OpenAI

client = OpenAI(
    base_url="https://<gateway>/v1/openai",
    api_key=os.environ["ADALINK_APP_TOKEN"],
)

stream = client.chat.completions.create(
    model="assistant:0190a1c4-0000-7000-8000-00000000a1c4",
    messages=[{"role": "user", "content": "Resuma o pipeline de vendas."}],
    stream=True,
    extra_body={"chat_id": "0197a3b2-1111-7222-8333-444455556666"},
)
for chunk in stream:
    print(chunk.choices[0].delta.content or "", end="")
```

### SDK OpenAI (Node)

```ts
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'https://<gateway>/v1/openai',
  apiKey: process.env.ADALINK_APP_TOKEN,
});

const completion = await client.chat.completions.create({
  model: 'anthropic/claude-sonnet-4.6',
  messages: [{ role: 'user', content: 'Olá!' }],
});
console.log(completion.choices[0].message.content);
```

### LibreChat / n8n

Configure um endpoint "OpenAI compatible" com:

- **Base URL**: `https://<gateway>/v1/openai`
- **API Key**: um app token da Adalink
- **Models**: buscados automaticamente de `GET /models`, ou informe um
  `assistant:<uuid>` manualmente para falar com um especialista.

## Billing e auditoria

Cada turno emite um evento `usage.recorded` com
`metadata.source: 'openai-compat'`, `conversationId` (o `chat_id` efetivo) e
`specialistId` apenas no modo `assistant:`. O credits-service resolve o pricing
pelo `modelName` e debita a wallet da organização. Consulte:

- `GET /v1/usage` — eventos de consumo (feature `CHAT`)
- `GET /v1/wallet` — saldo da organização

Organizações com **BYO-LLM** (chave própria de provider) têm o turno marcado
como `usageSource: 'BYO'` e **não** são debitadas em créditos — o custo é pago
direto ao provider.

## Limitações do M1

1. `usage` zerado no não-stream (billing ocorre; eco no JSON é placeholder).
2. `assistant:<slug>` não suportado — apenas UUID.
3. `GET /models` não lista os especialistas da org.
4. Sem `tools`, `n > 1` ou `logprobs` (400 `unsupported_parameter`). Imagem na entrada só como `data:` URL.
5. `response_format` não se aplica ao stream AG-UI.

## Referências de implementação

- Guia de uso para apps integrados (SSO + agentes + este endpoint): [INTEGRATED-APPS-GUIDE.md](./INTEGRATED-APPS-GUIDE.md)
- Gateway (auth + roteamento): `apps/api-gateway/src/auth/openai-compat-path.ts`,
  `apps/api-gateway/src/auth/jwt-auth.guard.ts`, `apps/api-gateway/src/proxy/proxy.service.ts`
- Chat-service (controller + tradutores): `apps/chat-service/src/infrastructure/http/controllers/openai-compat.controller.ts`,
  `apps/chat-service/src/application/openai-compat/`
- Testes de regressão: `.claude/skills/regression-chat/SKILL.md`, seção 24, no
  repositório `adalink-platform`
