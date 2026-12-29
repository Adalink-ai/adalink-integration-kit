---
name: adaflow-generic-chat
description: Integra este app ao chat genérico OpenAI-compatible da plataforma Adalink (/v1/openai/chat/completions com modelo do catálogo) para chamadas pontuais de LLM — classificação, extração, sumarização. Use quando o pedido for uma chamada genérica de LLM via Adalink sem especialista.
allowed-tools: Read, Edit, Write, Bash, Glob, Grep
---

# Integração com Adaflow Generic Chat (OpenAI-compatible)

Chamada **genérica e pontual** a uma LLM do catálogo via a superfície
OpenAI-compatible. Fonte de verdade: o
[guia de apps integrados](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/INTEGRATED-APPS-GUIDE.md)
(seções 3 e 3.1) e o
[contrato OpenAI-compat](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/OPENAI-COMPAT.md)
(request, erros, limitações do M1).

## Antes de tudo: o contrato desta rota

Verifique a chamada que vai migrar:

- **Saída estruturada** — `response_format` (`text`, `json_object`,
  `json_schema`) é aplicado e validado; `generateObject`/`streamObject` (AI SDK)
  e `beta.chat.completions.parse` (SDK OpenAI) funcionam. Fora do formato, o
  turno falha com `structured_output_invalid`.
- **Imagem** — `image_url` com `data:` URL em base64, só na última mensagem
  `user` (até 5 imagens, 5 MB cada, 12 MB no total). Hoje URL `https` responde
  `400`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: URL `https://`
  pública, baixada no servidor com proteção contra SSRF (`http://`, endereço
  interno, redirect para fora de `https://`, tipo ou tamanho errado → `400`).
- **PDF** — na produção, `400`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: parte
  `file` com `file_data: "data:application/pdf;base64,..."` na última mensagem
  `user`, até 5 PDFs de 10 MB, no mesmo teto de 12 MB das imagens. O texto do
  PDF passa pelo DLP de entrada; modelo sem PDF nativo é trocado (o `model` da
  resposta ecoa o pedido).
- **`tools` do cliente** — na produção, `400 unsupported_parameter`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**:
  `tools`, `tool_choice` e `parallel_tool_calls` no contrato
  clássico da OpenAI, só com modelo do catálogo e sem `chat_id`, stream AG-UI
  ou turno retomável. O modelo devolve `tool_calls` com
  `finish_reason: "tool_calls"`, o app executa e manda o resultado numa
  mensagem `role: "tool"` no request seguinte, com o histórico inteiro. A
  plataforma nunca executa essas ferramentas. Ferramenta que também serve ao
  chat do Adaflow ou precisa de aprovação humana continua como servidor MCP de
  um especialista (skill `adaflow-assistants`). Ver a seção 3.4 do guia e
  "Ferramentas do app" no contrato.
- Campo fora do contrato responde `400 unsupported_parameter` com o nome do
  campo; nada é descartado em silêncio.

## Quando usar este modo (vs assistants)

Use o chat genérico para transformações pontuais de texto — classificação,
extração de campos, sumarização, tradução, moderação — em que o prompt vive
no código do app. Se o agente será reutilizado no Adaflow/outros apps, ou
precisa de conectores/tools MCP/memória, use a skill `adaflow-assistants` (o agente
é criado no Adaflow). Tabela de decisão na seção 3.1 do guia.

## Passos de implementação

1. **Escolher o modelo**: `GET /v1/openai/models` lista o catálogo curado no
   shape OpenAI (**disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**, a lista traz
   também os especialistas como `assistant:<uuid>`: filtre pelos ids sem o
   prefixo `assistant:` para ficar só com o catálogo). Para tarefas simples
   (classificação), prefira um modelo barato/rápido (ex.:
   `anthropic/claude-haiku-4.5`).

2. **Chamada via SDK OpenAI** — trocar só `baseURL` + API key:

   ```ts
   import OpenAI from 'openai';

   // apiKey vai como Bearer. Exceção do /v1/openai: app token é aceito como
   // Bearer aqui. Com usuário logado no fluxo, use o JWT do handoff.
   const client = new OpenAI({
     baseURL: 'https://zeus.adalink.app/v1/openai',
     apiKey: credencial,
   });

   const completion = await client.chat.completions.create({
     model: 'anthropic/claude-haiku-4.5',
     messages: [
       { role: 'system', content: 'Classifique o ticket em urgente|normal|baixo. Responda só a label.' },
       { role: 'user', content: textoDoTicket },
     ],
     temperature: 0,
   });
   ```

3. **Stateless por padrão** — sem `chat_id`, cada request é independente e o
   `messages[]` é a fonte da verdade do turno. Para histórico server-side,
   `chat_id` funciona também no modo genérico, mas se você precisa de memória
   de agente, reavalie se o caso não é de especialista (seção 3.1 do guia).

## Regras e limitações (M1)

- Credencial: server-to-server → app token; com usuário logado → JWT
  (ver seção "Credenciais" do guia). Nunca enviar `x-ada-token` E
  `Authorization` juntos — o `x-ada-token` prevalece e o Bearer é ignorado.
- Pedir modelo concreto exige a permissão `chat.models.select` no usuário da
  credencial (no app token, o usuário criador) — sem ela, `403 model_blocked`.
- Subset M1: sem `n > 1` nem `logprobs`. Hoje também sem `tools`, sem PDF e
  com imagem só como `data:` URL; na homolog e, na produção, depois da promoção do PR
  [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800), valem `tools`, PDF e imagem por URL `https://` (ver seção
  acima). Campo desconhecido responde `400 unsupported_parameter`.
- `usage` vem real ou omitido (nunca zerado); no stream, peça com
  `stream_options: { include_usage: true }`. Fonte de verdade do consumo:
  `GET /v1/usage`.
- `finish_reason: "length"` = resposta truncada por `max_tokens` (pode vir
  com `content` vazio) — trate como falha, não como resposta.
- Billing/governança valem: saldo (`429 insufficient_quota`), model-policy,
  allowlist (`403 model_blocked`). Saldo zerado é condição do tenant →
  aviso informativo ao usuário, nunca erro de sistema.

## Validação

1. `GET /v1/openai/models` responde e contém o modelo escolhido.
2. Chamada não-stream retorna `choices[0].message.content` coerente;
   `stream: true` entrega chunks e termina com `data: [DONE]`.
3. Modelo inventado → `404 model_not_found` no envelope OpenAI.
4. Consumo aparece em `GET /v1/usage` com `metadata.source: 'openai-compat'`.
5. Se a chamada espera JSON: teste com entrada que force um campo
   obrigatório/enum e confirme que o app **rejeita** resposta fora do schema
   (não basta um caso feliz).
6. Se o app usa `tools` (na homolog e, na produção, depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): um
   turno que termina em `finish_reason: "tool_calls"`, o app executa e manda a
   mensagem `tool`, e o segundo turno termina em `stop` usando o resultado. Com
   `chat_id` ou `assistant:<uuid>` junto, a resposta é
   `400 unsupported_parameter` (não é bug).
