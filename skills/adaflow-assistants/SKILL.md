---
name: adaflow-assistants
description: Integra este app a um especialista (assistant) do Adaflow via API OpenAI-compatible com assistant:<uuid> — skills, conectores, tools MCP, memória server-side e governança. Use quando o pedido for conversar com um especialista/assistant da plataforma Adalink ou expor tools do app para um especialista via MCP.
allowed-tools: Read, Edit, Write, Bash, Glob, Grep
---

# Integração com Adaflow Assistants (especialistas)

Conecta este app a um **especialista** da organização via API
OpenAI-compatible. Fonte de verdade: o
[guia de apps integrados](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/INTEGRATED-APPS-GUIDE.md)
(seções 3, 3.1 e 3.2) e o
[contrato OpenAI-compat](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/OPENAI-COMPAT.md).

## Quando usar este modo (vs chat genérico)

Use assistants quando o agente será usado no Adaflow E/OU em outros projetos,
ou quando precisa de conectores, skills, tools MCP ou memória. O agente é
criado e mantido **no Adaflow** (prompt, modelo, tools) — o app só consome.
Para chamada pontual de LLM (classificação, extração), use a skill
`adaflow-generic-chat`. Tabela de decisão completa na seção 3.1 do guia.

> **RAG vale por API** quando o especialista tem `ragEnabled`: as bases de
> conhecimento vinculadas são consultadas também nas chamadas
> `assistant:<uuid>`. Dados que vivem no banco do app continuam melhor como
> tool MCP do próprio app (passo 2), com a autorização dele.

## Passos de implementação

1. **Descobrir o especialista.** Hoje ele não aparece em `GET /models` e
   `model` aceita só `assistant:<uuid>`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: `GET /v1/openai/models` lista, depois do catálogo, os
   especialistas que a credencial pode usar (`assistant:<uuid>`, com `name` e
   `description`, até 200), e `model` aceita também `assistant:<slug>`: o slug
   de um especialista de plataforma ou o `externalId` do especialista que o app
   provisionou para a pessoa em `PUT /v1/specialists/external/:externalId`
   (ex.: `assistant:elos:elo-42`), sem guardar UUID. Especialista da
   organização criado pela tela não tem slug: use o UUID.

   ```bash
   # usuário logado
   curl "https://zeus.adalink.app/v1/specialists" -H "Authorization: Bearer $JWT"
   # server-side: app token SÓ no x-ada-token aqui (Bearer → 401 invalid_token)
   curl "https://zeus.adalink.app/v1/specialists" -H "x-ada-token: $ADALINK_APP_TOKEN"
   ```

   Guarde o UUID em env (ex.: `ADAFLOW_ASSISTANT_ID`) em vez de listar a cada
   request.

2. **(Opcional) Tools do app via MCP** — para o especialista consultar dados
   do app: exponha um servidor MCP (Streamable HTTP, autenticação Bearer),
   cadastre-o na organização no Adaflow e habilite as tools no especialista.
   As tools executam no servidor da plataforma; o app recebe só o texto final.
   Nomes viram `mcp_<servidor>_<tool>` — servidor em minúsculas com
   `[^a-z0-9]` → `_` (ex.: `BIB Normas-Bacen` + `buscar_norma` →
   `mcp_bib_normas_bacen_buscar_norma`). Use o nome completo no prompt do
   especialista quando citar tools.

   **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)** (seção 3.5 do guia):
   - **DLP nas tools MCP.** As regras DLP da organização passam pelos
     argumentos (indo ao servidor do app) e pelo resultado (voltando ao
     modelo). Bloquear: a chamada não chega ao servidor, ou o resultado é
     descartado, e a tool volta com `errorCode: "MCP_DLP_BLOCKED"`. Mascarar:
     o trecho chega como `[REDACTED:TIPO]`. O servidor MCP do app não pode
     depender de receber o dado sensível em claro: valide e devolva um erro de
     argumento legível. O guard de DLP é obrigatório no executor de tools MCP
     (sem ele o serviço não sobe).
   - **Lista de tools em cache.** Depois dos 10 minutos de cache, a lista
     vencida ainda serve o turno na hora por até 24 h e é revalidada em
     segundo plano; só o primeiro acesso espera a listagem (até 5 s). Mantenha
     o `tools/list` do servidor rápido; tool nova aparece depois da
     revalidação ou de uma mudança no cadastro do servidor.

3. **Chat via SDK OpenAI** — trocar só `baseURL` + API key:

   ```python
   from openai import OpenAI

   # api_key vai como Bearer. Exceção do /v1/openai: app token é aceito como
   # Bearer aqui. Com usuário logado no fluxo, use o JWT do handoff.
   client = OpenAI(
       base_url="https://zeus.adalink.app/v1/openai",
       api_key=credencial,
   )
   stream = client.chat.completions.create(
       model="assistant:<uuid-do-especialista>",
       messages=[{"role": "user", "content": "..."}],
       stream=True,
       extra_body={"chat_id": chat_id},  # memória server-side
   )
   ```

4. **Memória com `chat_id`** — envie um UUID no body (`chat_id`) ou header
   `x-chat-id`; os turnos seguintes reidratam o histórico server-side (mande
   só a mensagem nova). SEMPRE persista o id efetivo que volta no header
   `x-chat-id` da resposta — se o id enviado pertencer a outro
   usuário/organização, o backend cria conversa nova com id próprio.

## Regras

- Credencial: JWT do usuário logado preferido (skill `adaflow-sso`); app
  token só server-to-server (ver seção "Credenciais" do guia).
- O modelo pinado do especialista é autoritativo — `temperature`/`max_tokens`
  do request não trocam o modelo.
- Especialista de outra org responde `404 model_not_found` — não tratar como
  bug, é isolamento de tenant.
- Governança e billing valem: saldo (`429 insufficient_quota`) e allowlist
  (`403 model_blocked`) são condições do tenant — mostre aviso informativo ao
  usuário, não erro de sistema.
- `response_format` (`json_schema`) é aplicado e validado também com
  especialista; imagem entra como `data:` URL. `tools` do cliente com
  `assistant:` responde `400 unsupported_parameter`, inclusive com o PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800): as tools do especialista rodam no
  servidor, e as do app entram como servidor MCP (passo 2). Campo fora do
  contrato responde `400 unsupported_parameter`.
- **Aprovação e JSON na mesma chamada.** A aprovação humana de tool só existe
  no stream AG-UI. Hoje o AG-UI recusa `response_format`: separe a extração e
  a conversa que age. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: AG-UI com
  `response_format` junto, o JSON validado sai no fim do turno, depois da
  aprovação (`CUSTOM` `structured_output`), numa chamada só.
- **Sem usuário logado (página pública)**: app token só no servidor do app,
  token dedicado, rate-limit na rota do app, `model` e `max_tokens` fixados no
  servidor — seção 3.3 do guia.

## Validação

1. `GET /v1/specialists` retorna o especialista esperado; chat com
   `assistant:<uuid>` responde seguindo o prompt dele (perguntar algo que só
   o prompt, uma tool MCP ou uma base de conhecimento do especialista com
   `ragEnabled` responde).
2. Memória: 2 turnos com o mesmo `chat_id`, o segundo enviando SÓ a mensagem
   nova — a resposta deve referenciar o turno 1.
3. Erros: UUID inexistente → `404 model_not_found`; nenhum erro engolido
   silenciosamente (todo catch loga e dá feedback na UI).
4. Na homolog e, na produção, depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800): o especialista aparece em
   `GET /v1/openai/models`, `assistant:<externalId>` responde como o UUID, e
   uma tool MCP chamada com um dado que a regra DLP da organização mascara
   chega ao servidor do app como `[REDACTED:TIPO]` sem derrubar a tool.
