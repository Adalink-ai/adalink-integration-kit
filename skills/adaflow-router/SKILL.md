---
name: adaflow-router
description: Integra este app aos modelos de IA pelo Adalink AI Router com o @adaflow/router-sdk (classificar, extrair, resumir, gerar texto, PDF, imagem, ferramentas do app, embeddings) e migra chamadas de modelo que hoje usam client.chat do @adaflow/sdk, o /v1/openai ou um provedor direto. Use quando o pedido for chamar um modelo de IA sem especialista.
allowed-tools: Read, Edit, Write, Bash, Glob, Grep
---

# Modelos de IA pelo Adalink AI Router

Toda chamada direta a modelo passa pelo Router, com o `@adaflow/router-sdk`.
Fonte de verdade: [guia de migração](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/MIGRACAO-ROUTER.md)
e o [README do SDK](https://github.com/Adalink-ai/router-sdk#readme).

## Quando usar

| O app precisa de | Use |
|---|---|
| Classificar, extrair, resumir, gerar texto, ler PDF ou imagem, embeddings | Esta skill |
| Especialista do Adaflow (`assistant:<uuid>`), com base de conhecimento, conectores, MCP ou memória | `adaflow-assistants`, com o `@adaflow/sdk` |
| Agente autônomo | `adaflow-autonomous-agent` |

O Router não atende `assistant:<uuid>`. Um app pode usar os dois SDKs.

## Passos

1. **Descubra o tipo de chave.** Pergunte se a dúvida não se resolver pelo código:
   - App com login pelo Adaflow: chave de **Aplicativo da Adalink**. Um superadmin
     cadastra o app na Central do console (https://console.adalink.app) e libera as
     organizações. É uma chave só.
   - Rotina sem pessoa logada, ou app de uma organização só: chave de **aplicação**,
     criada na tela Aplicações por um Criador ou Administrador da organização.
2. **Instale** `@adaflow/router-sdk` 0.2.0 ou mais novo, com versão exata.
3. **Configure só no servidor:** `ADALINK_ROUTER_API_KEY` (segredo) e
   `ADALINK_ROUTER_BASE_URL` (vazio na produção; na homologação,
   `https://adalink-api-gateway.onrender.com`). Nunca `NEXT_PUBLIC_*`. Nunca peça a
   chave no chat: diga à pessoa onde colocá-la.
4. **Confira o modelo** com `router.models.list()`. Não invente id. Se faltar um
   modelo, a pessoa pede a liberação à Adalink.
5. **Faça a chamada.** Com login, `userToken` é obrigatório em toda chamada feita por
   uma pessoa:

   ```ts
   import { createRouter } from '@adaflow/router-sdk';

   const router = createRouter();

   const answer = await router.chat.completions.create(
     { model: 'adalink/auto', messages: [{ role: 'user', content: texto }] },
     { userToken: session.token }, // JWT do Adaflow. Só com chave de Aplicativo da Adalink.
   );
   ```

   Sem `userToken`, a chave de Aplicativo cobra a organização dona do app. Com chave
   de aplicação comum, `userToken` responde 403: não envie.
6. **Trabalho que passa de 15 minutos** (fila, lote): troque o JWT com
   `router.userTokens.create(jwt)` e use o token devolvido em `userToken`.
7. **Resposta em JSON:** `router.chat.completions.createObject`. O Router não confere o
   resultado: valide com Zod antes de gravar.

## Migrar uma chamada existente

Procure `client.chat.`, `/v1/openai`, `new OpenAI(` e `@ai-sdk/`. Se o `model` for
`assistant:...`, não migre.

| Antes (`@adaflow/sdk`) | Depois (`@adaflow/router-sdk`) |
|---|---|
| `client.chat.create(p)` | `router.chat.completions.create(p, { userToken })` |
| `client.chat.stream(p)` | `create({ ...p, stream: true }, { userToken })` |
| `client.chat.createObject(p)` | `router.chat.completions.createObject(p, { userToken })` |
| `client.chat.models()` | `(await router.models.list()).data` |
| `maxTokens`, `toolChoice` | `max_tokens`, `tool_choice` |
| `includeUsage: true` | `stream_options: { include_usage: true }` |
| `result.content` | `result.choices[0]?.message.content` |
| `pdfPart`, `imagePart` | Mesmos nomes, importados do `@adaflow/router-sdk` |

Não tem equivalente, e exige ajuste no app:

- `chatId`: o Router não guarda histórico. Envie as mensagens anteriores em `messages`.
- `documentPart` (`file_id`): envie os bytes com `pdfPart`.
- `metadata`: registre a marca no próprio app.
- `parallelToolCalls`: na produção, o Router ainda recusa o campo. Não envie.

## Erros

`RouterApiError` traz `code`, `message` em português e `requestId`.

| Situação | O que fazer |
|---|---|
| `isQuotaExceeded` | Aviso informativo: a organização está sem saldo. Não é falha do app |
| `model_blocked`, `model_not_allowed`, `dlp_blocked` | Mostre `message`. É regra da organização |
| 403 `permission_denied` com `userToken` | Chave de aplicação comum, ou organização não liberada no Aplicativo |
| 401 `invalid_api_key` | Chave errada ou vencida, ou login vencido: renove a sessão |

Nunca volte sozinho para o `/v1/openai` nem para outro provedor quando o Router falhar.

## Validação

1. `router.models.list()` traz o modelo escolhido.
2. Uma chamada comum e uma em stream respondem.
3. Com login: duas pessoas de organizações diferentes fazem uma chamada cada, e o
   console mostra o consumo na organização certa.
4. `git grep` não acha a chave no código nem em `NEXT_PUBLIC_*`.
5. Com `createObject`, uma entrada ruim é recusada pela validação do app.
