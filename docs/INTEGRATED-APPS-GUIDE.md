> **Fonte:** este guia é mantido em sincronia com `adalink-platform/docs/INTEGRATED-APPS-GUIDE.md`.
> Mudanças de contrato nascem lá e são espelhadas aqui.

# Guia de uso para apps integrados com Adaflow

Este guia é para desenvolvedores de **apps integrados** à plataforma Adalink:
aplicações internas ou parceiras (ex.: gestão, koder) hospedadas em domínios
`*.adalink.ai` / `*.adalink.app` que usam o **Adaflow como Identity Provider**
e consomem as APIs da plataforma através do **API Gateway**
(produção: `https://zeus.adalink.app`).

Ele cobre as três superfícies de integração:

| Superfície | Quando usar | Credencial |
|---|---|---|
| **SSO com Adaflow** (seção 1) | Autenticar o usuário no seu app sem tela de login própria | Sessão do Adaflow → JWT |
| **API de agentes autônomos** (seção 2) | Executar um agente específico da organização passando o `agentId` | JWT do usuário |
| **Chat OpenAI-compatible** (seção 3) | Chat genérico com qualquer modelo do catálogo, usando SDKs OpenAI | JWT do usuário (preferido) ou app token |
| **Especialistas via `assistant:<uuid>`** (seção 3.2) | Conversar com um especialista da organização — com skills, conectores, tools MCP, memória server-side e governança (RAG ainda não vale por API) | JWT do usuário (preferido) ou app token |
| **Repositórios de conhecimento** (seção 4) | Criar bases de documentos, subir arquivos e vinculá-los ao RAG dos especialistas (usado no chat do Adaflow) | JWT do usuário (`ADMIN`/`CREATOR`) |

## Credenciais: prefira o JWT do usuário logado

O gateway aceita duas credenciais, mas elas **não são equivalentes** — a regra
é:

> **Sempre que houver um usuário logado no fluxo, use o JWT dele**
> (`Authorization: Bearer <jwt>`, obtido via SSO handoff — seção 1).
> **Só quando não há usuário logado** (backend server-side, job agendado,
> integração headless) use um **app token** no header `x-ada-token`.

| | **JWT do usuário (preferido)** | **App token (`x-ada-token`)** |
|---|---|---|
| Como enviar | `Authorization: Bearer <jwt>` | Header `x-ada-token: <token>` |
| Como obter | SSO handoff (seção 1) | `POST /gateway/app-tokens` (listar: `GET`; rotacionar: `POST /gateway/app-tokens/:id/rotate`) |
| Vida útil | Curta — renovado de graça refazendo o handoff | Longa — segredo que precisa ser guardado, rotacionado e revogável |
| Quem "assina" a ação | O usuário real da sessão, com role e permissões **atuais** | O usuário que **criou** o token — o contexto (usuário, organização, role) é pinado na criação |
| Quando usar | Toda ação feita a partir da UI do seu app, em nome de quem está usando | Server-to-server, sem browser/sessão no fluxo |

Por que essa ordem importa:

- **Auditoria correta** — com o JWT, cada execução de agente e cada mensagem
  fica atribuída ao usuário real. Com app token, *tudo* que o seu app fizer é
  atribuído ao usuário criador do token, independentemente de quem estava na
  tela.
- **Menos risco** — o JWT expira rápido e não é um segredo armazenado; o app
  token é um segredo de longa duração (vaza → precisa revogar/rotacionar).
- **RBAC vivo** — o JWT reflete o role e as permissões do usuário no momento
  da chamada; o app token carrega o contexto pinado na criação.

Cuidados:

- **Não envie os dois ao mesmo tempo**: se `x-ada-token` e `Authorization`
  vierem juntos, o gateway resolve o `x-ada-token` **primeiro** — o Bearer é
  ignorado.
- **Exceção do `/v1/openai`**: somente nesse prefixo o app token também é
  aceito como `Authorization: Bearer` (é a "API key" dos SDKs OpenAI, que não
  sabem enviar header custom). **Em todas as outras rotas** (ex.:
  `/v1/specialists`, `/v1/repositories`, `/v1/autonomous-agents`), sem JWT, o
  app token vai **só** no header `x-ada-token` — enviado como Bearer, ele é
  lido como JWT e a resposta é `401 invalid_token`. O `@adaflow/sdk` já faz
  isso: `appToken` sempre sai como `x-ada-token`.
- Tokens criados antes do multi-org (sem organização pinada) são rejeitados
  como `legacy_token` — rotacione ou crie um novo.

Em ambos os casos o gateway é o único ponto de validação: ele resolve a
credencial e injeta o contexto (`organizationId`, `userId`, permissões) para
os serviços downstream. Seu app **nunca** informa `organizationId` no body —
ele vem sempre da credencial.

---

## 1. SSO com Adaflow (handoff)

O Adaflow é o Identity Provider da plataforma. Seu app não implementa tela de
login: ele redireciona o browser para o Adaflow, que devolve o JWT da sessão
via fragment de URL.

### Fluxo

```mermaid
sequenceDiagram
    participant App as App integrado
    participant Adaflow as Adaflow
    participant GW as API Gateway

    App->>Adaflow: redirect para /sso/handoff?redirect-url=URL_DO_APP
    Adaflow->>Adaflow: valida dominio do redirect-url
    alt sem sessao no Adaflow
        Adaflow->>Adaflow: redirect para /login com returnTo
        Adaflow->>Adaflow: usuario faz login e volta ao handoff
    end
    Adaflow->>App: location.replace URL_DO_APP com fragment sso_token
    App->>App: le o fragment, salva o JWT e limpa a URL
    App->>GW: chamadas com Authorization Bearer JWT
```

Passo a passo:

1. **Redirecione o browser** para:

   ```
   https://<adaflow>/sso/handoff?redirect-url=<url-do-seu-app>
   ```

   O `redirect-url` deve ser a URL completa (URL-encoded) para onde o token
   será entregue no seu app.

2. **Validação do destino** (proteção contra open redirect / roubo de sessão):
   o Adaflow só entrega o token se o `redirect-url` for `https` (http apenas
   em `localhost`/`127.0.0.1`, para dev) **e** o host for exatamente
   `adalink.ai` / `adalink.app` ou um subdomínio deles
   (`ALLOWED_SSO_REDIRECT_HOSTS`). Destino fora da allowlist → tela
   "Aplicativo não autorizado" e nenhum token é entregue.

3. **Com sessão ativa**, o Adaflow redireciona de volta entregando o JWT no
   **fragment** da URL:

   ```
   <url-do-seu-app>#sso_token=<jwt-url-encoded>
   ```

   O fragment é usado de propósito: o browser não o envia ao servidor nem o
   vaza pelo header `Referer`.

4. **Sem sessão**, o Adaflow redireciona para
   `/login?returnTo=/sso/handoff?redirect-url=...`; após o login o usuário
   volta automaticamente ao handoff e o token é entregue (passo 3).

5. **No seu app**, use `createSsoSession` do `@adaflow/sdk` — ele guarda o
   token, anexa o `Authorization`, renova em 401 e traz as proteções
   anti-loop de redirect já embutidas:

   ```ts
   import { createSsoSession } from '@adaflow/sdk';

   export const session = createSsoSession({
     adaflowUrl: 'https://<adaflow>',
     authUrl: 'https://<gateway>', // rotas /v1/auth/* (ou o proxy do seu app)
     callbackUrl: '/auth/callback', // página do redirect-url (default)
     onSessionLost: () => {
       // renovação automática esgotada — mostre sua tela de "Entrar".
       // NÃO redirecione ao handoff daqui: recriaria o loop.
     },
   });

   // Botão "Entrar com Adaflow"
   session.login();

   // Na página /auth/callback (destino do redirect-url)
   session.completeLogin(); // consome #sso_token, salva e limpa a URL

   // Nas chamadas à API — renovação em 401 já tratada
   const res = await session.fetch(
     'https://zeus.adalink.app/v1/autonomous-agents',
   );

   // UI reativa (React): useSyncExternalStore(session.subscribe, session.getJwt, () => null)
   ```

6. **Expiração**: o JWT vale 15 minutos. Junto com ele o handoff entrega um
   código de uso único (`#sso_code=`, 3 minutos). Com `authUrl`, o
   `completeLogin()` troca o código por uma sessão de 7 dias
   (`POST /v1/auth/partner/handoff/exchange`, sem cookie) e o `session.fetch`
   renova o JWT em `GET /v1/auth/token` sem sair da página, inclusive quando o
   usuário fica mais de 1 hora parado no Adaflow. A sessão é restrita às rotas
   que o SDK usa (escopo `sso-app`).

   Só quando essa renovação é recusada (sessão de 7 dias vencida ou
   encerrada), ou sem `authUrl`, renovar é repetir o handoff. Se a sessão do
   Adaflow ainda existir, o ciclo é transparente para o usuário: ele volta ao
   seu app já com um token novo, sem digitar senha. `session.fetch` faz isso
   sozinho ao receber `401` (e proativamente quando o `exp` do token já
   passou).

   Se o seu app chama o gateway pelo próprio proxy, o proxy precisa repassar
   `POST /v1/auth/partner/handoff/exchange`, `GET /v1/auth/token` e
   `POST /v1/auth/sign-out`, mantendo o header `Origin` do browser.

   > **Se for implementar a renovação à mão** (sem `createSsoSession`), três
   > armadilhas já causaram loop infinito de redirect em produção — todas
   > invisíveis nos testes com 401 consistente e disparadas justamente quando
   > a sessão do Adaflow está viva (a volta do handoff é instantânea):
   >
   > 1. **Guarda de retry rearmável.** Dashboards fazem dezenas de chamadas em
   >    paralelo e respostas `200`/`401` chegam misturadas (cache de validação
   >    por instância no seu servidor, instabilidade momentânea do gateway).
   >    Uma guarda "liberada quando alguma chamada dá certo" é rearmada por
   >    cada `200`, e o `401` seguinte dispara outro handoff — para sempre.
   >    Use uma guarda **por tempo** (cooldown, ex.: 60s) que nenhuma resposta
   >    individual consegue rearmar.
   > 2. **401 sem dono.** Uma request em voo com o token antigo responde `401`
   >    atrasado depois de o handoff já ter salvo o token novo; reagir a ela
   >    apaga a sessão recém-renovada. Só trate o `401` se o token **daquela
   >    request** ainda for o corrente.
   > 3. **Redirects concorrentes.** Vários `401` simultâneos disparam vários
   >    handoffs. Depois que um redirect começou, ignore os demais
   >    (single-flight).
   >
   > E no **seu servidor**, se ele valida o JWT perguntando ao gateway: gateway
   > inacessível deve virar `503`, nunca `401` — instabilidade de rede não é
   > sessão morta, e um `401` falso derruba a sessão do usuário e alimenta o
   > ciclo acima.

> **Nota — `/sso/finish` não é para apps integrados.** Existe uma variante de
> handoff (`/sso/finish#ott=...` + `POST /v1/auth/sso/handoff/exchange`) usada
> internamente pelo próprio Adaflow em domínios white-label, para trocar um
> one-time token por cookie de sessão após callbacks OIDC. Apps parceiros usam
> apenas o fluxo `/sso/handoff?redirect-url=` descrito acima.

---

## 2. API de agentes autônomos (JWT + `agentId`)

Executa um agente autônomo da organização passando o id dele. Rotas do
agents-service, expostas via gateway sob o prefixo **`/v1/autonomous-agents`**.

Autenticação: `Authorization: Bearer <JWT do handoff>`. A organização e o
usuário vêm do token. Requer a permissão `autonomous-agents.execute` (scope
`write`); o `:id` é sempre UUID.

| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/v1/autonomous-agents` | Lista os agentes da organização (paginado) — use para descobrir o `agentId` |
| `GET` | `/v1/autonomous-agents/:id` | Detalhe de um agente |
| `POST` | `/v1/autonomous-agents/:id/execute` | Execução **síncrona** — responde ao final |
| `GET` | `/v1/autonomous-agents/:id/stream` | Execução com **streaming SSE** |

### Execução síncrona

```bash
curl -X POST "https://zeus.adalink.app/v1/autonomous-agents/<agentId>/execute" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "input": "Quais são os produtos mais vendidos este mês?",
    "threadId": "thread-opcional-para-manter-contexto"
  }'
```

Body (`ExecuteAgentDto`):

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `input` | string (máx. 50.000) | sim | Mensagem ou comando para o agente |
| `threadId` | string | não | Id de thread para manter contexto entre execuções — reenvie o mesmo valor nas chamadas seguintes |

Resposta (`AgentExecutionResponseDto`):

```json
{
  "id": "<execução>",
  "agentId": "<agentId>",
  "input": "Quais são os produtos mais vendidos este mês?",
  "output": "Os produtos mais vendidos este mês são: ...",
  "threadId": "thread-opcional-para-manter-contexto",
  "status": "completed"
}
```

`status` ∈ `pending | running | completed | failed | cancelled`; em falha, o
campo `error` traz a mensagem.

### Execução com streaming (SSE)

`GET /v1/autonomous-agents/:id/stream?input=<mensagem>&threadId=<opcional>` —
resposta `text/event-stream`; cada evento traz um chunk JSON em `data:`.

```ts
const url = new URL(
  `https://zeus.adalink.app/v1/autonomous-agents/${agentId}/stream`,
);
url.searchParams.set('input', 'Resuma as vendas da semana');

// EventSource não envia headers — use fetch com stream para mandar o Bearer
const res = await fetch(url, {
  headers: { Authorization: `Bearer ${jwt}`, Accept: 'text/event-stream' },
});
const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
for (;;) {
  const { value, done } = await reader.read();
  if (done) break;
  for (const line of value.split('\n')) {
    if (line.startsWith('data: ')) {
      const chunk = JSON.parse(line.slice(6));
      // processe o chunk (texto parcial, eventos de tool, etc.)
    }
  }
}
```

### Erros comuns

| Status | Causa | Ação |
|---|---|---|
| `401` | JWT expirado ou inválido | Refazer o handoff (seção 1) |
| `403` | Sem a permissão `autonomous-agents.execute` ou feature flag desligada | Verificar role/flags da organização |
| `404` | `agentId` inexistente ou de outra organização | Conferir o id via `GET /v1/autonomous-agents` |
| `429` | Saldo de créditos insuficiente ou rate-limit | Verificar `GET /v1/wallet`; aplicar backoff |

> **Especialistas não usam essa API.** Para conversar com um **especialista**
> (assistant) da organização — com tools, memória e governança — use a API
> OpenAI-compatible com `model: "assistant:<uuid>"` (seção 3.2). O UUID do
> especialista vem de `GET /v1/specialists`.

---

## 3. Chat genérico OpenAI-compatible (`/v1/openai/*`)

Superfície compatível com a API da OpenAI — qualquer SDK/cliente OpenAI
funciona trocando apenas `baseURL` e API key. Documentação completa em
[OPENAI-COMPAT.md](./OPENAI-COMPAT.md); resumo:

- **Base URL**: `https://<gateway>/v1/openai`
  (produção: `https://zeus.adalink.app/v1/openai`).
  O path completo do chat é `/v1/openai/chat/completions` — não existe
  `/chat/openai/*`.
- **Endpoints**: `POST /chat/completions` (stream e não-stream) e
  `GET /models` (catálogo curado no shape OpenAI).
- **Credencial**: com usuário logado no fluxo, **prefira o JWT do handoff**
  como `Authorization: Bearer` (a resposta fica atribuída ao usuário real).
  Sem usuário logado (server-to-server), a "API key" do SDK é um **app token**
  da Adalink — aceito como `Authorization: Bearer` somente neste prefixo, ou
  no header `x-ada-token`.
- **Semântica dual do `model`**:
  - `<gatewayId>` do catálogo (ex.: `anthropic/claude-sonnet-4.6`) —
    passthrough genérico, sem especialista;
  - `assistant:<uuid>` — conversa com um **especialista** da organização
    (detalhado abaixo).
- **Billing e governança valem integralmente**: saldo de créditos,
  model-policy e allowlist por centro de custo; cada turno emite
  `usage.recorded` (`metadata.source: 'openai-compat'`). Consumo em
  `GET /v1/usage`, saldo em `GET /v1/wallet`.

> ⚠️ **Antes de migrar uma chamada de LLM para esta rota**, confira o contrato:
> `response_format` (`text`, `json_object` e `json_schema`) é aplicado, e
> imagem entra como `image_url` com `data:` URL na última mensagem `user`.
> `tools`, `tool_choice` e qualquer campo fora do contrato respondem
> `400 unsupported_parameter` com o nome do campo (antes eram descartados em
> silêncio). Para `tools` definidas pelo app, imagem por URL `https` ou PDF,
> veja a seção 3.4. Detalhes em [OPENAI-COMPAT.md](./OPENAI-COMPAT.md).

Exemplo mínimo (passthrough genérico, SDK OpenAI):

```ts
import OpenAI from 'openai';

// A apiKey vai como `Authorization: Bearer` — no prefixo /v1/openai (e SOMENTE
// nele) o gateway aceita app token como Bearer, para SDKs OpenAI funcionarem
// sem header custom. Com usuário logado, passe o JWT do handoff aqui no lugar.
const client = new OpenAI({
  baseURL: 'https://zeus.adalink.app/v1/openai',
  apiKey: process.env.ADALINK_APP_TOKEN,
});

const completion = await client.chat.completions.create({
  model: 'anthropic/claude-sonnet-4.6',
  messages: [{ role: 'user', content: 'Olá!' }],
});
console.log(completion.choices[0].message.content);
```

### 3.1 Quando usar a API genérica vs a API de assistants

Os dois modos usam o mesmo endpoint (`POST /chat/completions`) — o que muda é
o valor do campo `model`. A escolha é uma decisão de **onde vive a
inteligência do agente**:

> **O agente vai ser usado no Adaflow e/ou em outros projetos, ou precisa de
> conectores, tools MCP ou memória?** Crie o especialista **no Adaflow** e
> converse com ele pela API de assistants (`model: "assistant:<uuid>"`).
>
> **É uma chamada genérica e pontual a uma LLM** (ex.: classificar um texto)?
> Use a API genérica com um modelo do catálogo
> (`model: "<gatewayId>"`).

| Critério | API de assistants (`assistant:<uuid>`) | API genérica (`<gatewayId>`) |
|---|---|---|
| Onde o agente é definido | **No Adaflow** (prompt, modelo, bases, skills) — fonte única, reutilizado pelo Adaflow e por todos os apps integrados | No código do seu app (o prompt vai no `messages[]` de cada request) |
| RAG (bases de conhecimento) | **Ainda não por API** — as bases vinculadas só são consultadas no chat do Adaflow (ver seção 3.2) | Não |
| Conectores, skills e tools MCP | Sim — ferramentas do especialista, executadas server-side, com gate de aprovação | Não |
| Memória / histórico | Sim — `chat_id` reidrata a conversa do especialista server-side | Stateless por natureza (o `chat_id` guarda histórico, mas sem contexto de especialista) |
| Manutenção do prompt | Central, no Adaflow — ajustes valem para todos os apps sem deploy | Cada app mantém (e versiona) o próprio prompt |
| Casos típicos | Assistente de vendas embutido no seu app, copiloto de suporte, qualquer agente que também atende usuários pelo Adaflow | Classificação, extração de campos, sumarização, tradução, moderação — transformações pontuais de texto |

Exemplos concretos:

- *"Preciso classificar tickets em `urgente | normal | baixo`"* → chamada
  genérica: `model: "anthropic/claude-haiku-4.5"` com o prompt de
  classificação no próprio request. Criar um especialista para isso seria
  burocracia sem ganho — não há RAG, conector nem reuso pelo chat.
- *"Meu app tem um assistente que responde sobre os dados do próprio app"* →
  o app expõe um servidor MCP com as consultas, o especialista no Adaflow
  usa essas tools e o app conversa com ele via `assistant:<uuid>`. O mesmo
  especialista atende no chat do Adaflow e no seu app, e o time ajusta o
  prompt sem tocar no seu código.

Nos dois modos a governança é a mesma: saldo de créditos, model-policy,
allowlist por centro de custo e `usage.recorded` valem igualmente.

### 3.2 Especialistas (assistants) — tools, memória e governança

Este é o modo mais poderoso da integração: em vez de um modelo cru, seu app
conversa com um **especialista** configurado na plataforma — e o que o
especialista tem vale na resposta:

- **Prompt e modelo pinado** — o system prompt e o modelo configurados no
  especialista são autoritativos (o `temperature`/`max_tokens` do request não
  trocam o modelo);
- **Skills, conectores e tools MCP** — skills ativas, conectores (Drive,
  e-mail, etc.) e as tools dos servidores MCP habilitados no especialista
  ficam disponíveis e **executam no servidor da plataforma**, incluindo o
  gate de aprovação quando a ação exige consentimento. O cliente recebe só o
  texto final, não `tool_calls`. As tools MCP ganham o nome
  `mcp_<servidor>_<tool>` — regra completa em
  [OPENAI-COMPAT.md](./OPENAI-COMPAT.md#tools-mcp-do-especialista-modo-assistant);
- **Governança** — visibilidade por organização/time é validada (especialista
  de outra org responde `404 model_not_found`, nunca vaza), e o billing
  registra o `specialistId` no evento `usage.recorded`.

> ⚠️ **RAG ainda não vale por API.** As bases de conhecimento vinculadas ao
> especialista (seção 4) **não são consultadas** nas chamadas
> `assistant:<uuid>` — só no chat da UI do Adaflow. Um teste pela UI
> responder certo não garante o mesmo pelo app. Se o assistente do seu app
> precisa de documentos, exponha a busca como **tool MCP do próprio app**
> (padrão já validado em produção) até o suporte chegar.

**Passo 1 — descobrir o UUID do especialista.** Especialistas não aparecem em
`GET /v1/openai/models` (limitação do M1); liste-os pela API da plataforma:

```bash
# Com usuário logado (JWT)
curl "https://zeus.adalink.app/v1/specialists" \
  -H "Authorization: Bearer $ADALINK_JWT"

# Server-side (app token) — SEMPRE no header x-ada-token nesta rota
curl "https://zeus.adalink.app/v1/specialists" \
  -H "x-ada-token: $ADALINK_APP_TOKEN"
```

A exceção que aceita app token como `Authorization: Bearer` vale **só** no
prefixo `/v1/openai`. Em `/v1/specialists`, um Bearer com app token é tratado
como JWT e responde `401 invalid_token`. O usuário que criou o token precisa
ter permissão de leitura de especialistas. Na prática, como o UUID muda
raramente, configurar o `assistant:<uuid>` por variável de ambiente costuma
bastar.

Use o `id` (UUID) retornado — `assistant:<slug>` não é suportado no M1,
apenas `assistant:<uuid>`.

**Passo 2 — conversar, mantendo memória com `chat_id`.** Sem `chat_id` cada
request é stateless (o `messages[]` é a fonte da verdade do turno). Com
`chat_id` (UUID no body ou no header `x-chat-id`), o backend guarda e reidrata
o histórico server-side — a conversa vira uma conversa daquele especialista e
o seu app só precisa enviar a mensagem nova, não o histórico inteiro:

```python
from openai import OpenAI

# A api_key vai como `Authorization: Bearer`. Exceção do /v1/openai: app token
# é aceito como Bearer aqui (fora desse prefixo, Bearer é sempre JWT).
# Com usuário logado no fluxo, use o JWT do handoff como api_key.
client = OpenAI(
    base_url="https://zeus.adalink.app/v1/openai",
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

Detalhes de isolamento: se o `chat_id` enviado pertencer a outro
usuário/organização, uma conversa **nova** é criada com id próprio (nunca há
vazamento). O id efetivo volta sempre no header `x-chat-id` da resposta e no
`id` do completion (`chatcmpl-<uuid>`) — compare com o enviado para detectar
reatribuição e persista o id efetivo para os turnos seguintes.

Erros seguem o envelope OpenAI (`invalid_api_key`, `model_not_found`,
`insufficient_quota`, `rate_limit_exceeded`, `model_blocked`,
`request_forbidden`) — tabela completa e limitações conhecidas em
[OPENAI-COMPAT.md](./OPENAI-COMPAT.md).

### 3.3 Chat sem usuário logado (páginas públicas)

Uma página pública do seu app (ex.: um assistente aberto ao leitor, sem
login) não tem JWT. O único caminho é o **app token, usado exclusivamente no
servidor do app**:

```text
browser (sem login) ──► rota do SEU app (/api/...) ──► /v1/openai/chat/completions
                         app token fica aqui             (Bearer ou x-ada-token)
```

Regras:

- **O app token nunca vai ao browser** — nem em variável `NEXT_PUBLIC_*`, nem
  em bundle, nem em resposta. Quem tiver o token consome créditos da
  organização em nome do usuário criador.
- **Use um app token dedicado** para a página pública (descrição própria),
  separado do token dos jobs server-side: se houver abuso, você rotaciona ou
  revoga só ele (`POST /gateway/app-tokens/:id/rotate`).
- **Proteja a rota do app**: rate-limit por IP/sessão, limite de tamanho da
  mensagem e do histórico, e `max_tokens` fixo no servidor. O rate-limit da
  plataforma é por token — ele protege a plataforma, não o saldo da sua org
  contra um visitante abusivo.
- **Fixe o `model` no servidor** (ex.: `assistant:<uuid>` por env) — nunca
  aceite o modelo vindo do browser.
- Toda a atividade fica auditada como o usuário criador do token; se precisar
  distinguir o tráfego público, registre eventos próprios na trilha
  (seção 5) com `app` identificando a página.

### 3.4 Automações: saída estruturada e documentos

Pipelines automáticas (cron, upload, botão) costumam precisar de **JSON
validado por schema**, de **imagem ou PDF como entrada** e, às vezes, de
**tools definidas pelo próprio app**:

| Precisa de | Situação hoje no `/v1/openai` | O que fazer |
|---|---|---|
| JSON por schema (`response_format`, `generateObject`) | Suportado: `json_schema` é aplicado e validado; fora do formato, o turno falha com `structured_output_invalid` | Use `response_format` normalmente. Com stream, o JSON chega num chunk só no fim do turno. |
| Imagem na mensagem | Suportado como `data:` URL (PNG, JPEG, WEBP, GIF; até 5 por mensagem, 5 MB cada, 12 MB no total), só na última mensagem `user` | Envie em base64. URL `https` ainda não é aceita aqui. Modelo sem visão é trocado por um com visão. |
| PDF na mensagem, ou imagem por URL `https` | Não suportado (`400`) | Use o Router (abaixo) ou extraia o texto no app. |
| `tools` definidas pelo app | `400 unsupported_parameter` | Exponha as tools como servidor MCP de um especialista (seções 3.2 e 3.3, token de contexto, cofre e aprovação humana): é o caminho do chat e dos agentes do Adaflow. Se o app precisa que as tool calls voltem para ele executar, use o Router (abaixo). |

**Router da Adalink (`POST /v1/router/openai/chat/completions`).** Mesmo
contrato OpenAI, com `tools`, `tool_choice` e `parallel_tool_calls` (as tool
calls voltam ao app, com `finish_reason: 'tool_calls'`, também em stream),
`response_format`, imagem por `data:` ou `https` e PDF. Passa pelos gates de
saldo, limites, DLP e model-policy da plataforma e registra o consumo
(`usage.recorded`). Credencial: a **chave de aplicação do Router** (escopo
`router:invoke`, cadastrada na Central de aplicativos); para cobrar da pessoa
logada, envie o JWT dela em `x-adalink-user-token`. JWT de sessão sozinho
recebe `403`. Não tem RAG nem especialista: para isso, use o `/v1/openai` com
`assistant:<uuid>`.

Ao migrar uma pipeline, **teste com um caso em que o formato importa** (um
schema com enum ou campo obrigatório) — um teste feliz em que o modelo "por
acaso" responde JSON não prova nada.

---

## 4. Repositórios de conhecimento — criar e subir documentos

Repositórios são bases de arquivos reutilizáveis que abastecem o RAG dos
especialistas. O fluxo recorrente de um app integrado é: criar o repositório,
subir os documentos do cliente e vinculá-lo a um especialista — a partir daí
as conversas **no chat do Adaflow** com esse especialista respondem com base
nesses documentos.

> ⚠️ As conversas feitas pelo seu app via `assistant:<uuid>` **ainda não
> consultam** essas bases (seção 3.2). Subir e vincular documentos pela API
> funciona; o que falta é o RAG na rota `/v1/openai`.

Autenticação: **JWT do usuário** (as rotas de escrita exigem role `ADMIN` ou
`CREATOR`, a permissão `knowledge.repositories.create` e a feature flag
`knowledge.creation` ligada na organização).

### 4.1 Criar um repositório

```bash
curl -X POST "https://zeus.adalink.app/v1/repositories" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Base Jurídica",
    "description": "Contratos e pareceres do cliente",
    "visibility": "PRIVATE"
  }'
```

Body (`CreateRepositoryDto`):

| Campo | Tipo | Obrigatório | Descrição |
|---|---|---|---|
| `name` | string | sim | Nome do repositório |
| `description` | string | não | Descrição |
| `slug` | string (`a-z`, `0-9`, hífens) | não | Único na organização; gerado a partir do nome se omitido |
| `visibility` | `PRIVATE` \| `TEAM` \| `ORG` \| `PUBLIC` | não (default `PRIVATE`) | `TEAM` exige `teamIds` |
| `teamIds` | UUID[] | quando `visibility=TEAM` | Times com acesso |

Responde `201` com o repositório criado (guarde o `id`).

### 4.2 Subir documentos no repositório

O upload é em **3 passos** — o binário vai direto para o storage (R2) via
presigned URL, sem passar pelo gateway:

```bash
# 1. Pedir a presigned URL (máx. 500 MB por arquivo)
curl -X POST "https://zeus.adalink.app/v1/repositories/$REPO_ID/files/presign" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d '{"fileName": "contrato-social.pdf", "contentType": "application/pdf", "fileSize": 2097152}'
# → { "fileId": "<uuid>", "presignedUrl": "https://...", "storageKey": "..." }

# 2. Enviar o binário direto para a presigned URL (mesmo Content-Type do presign)
curl -X PUT "$PRESIGNED_URL" \
  -H "Content-Type: application/pdf" \
  --data-binary @contrato-social.pdf

# 3. Confirmar — dispara o pipeline de OCR/parsing/embedding
curl -X POST "https://zeus.adalink.app/v1/repositories/$REPO_ID/files/confirm" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"fileId\": \"$FILE_ID\"}"
```

Pontos importantes:

- **Sem o passo 3 o arquivo não existe para o RAG** — o `confirm` é o que
  dispara o processamento (OCR para PDF escaneado, parsing, page images,
  embedding). O processamento é **assíncrono**: acompanhe o status do arquivo
  em `GET /v1/repositories/:id/files`.
- Quem pode subir: o **criador do repositório**, `ADMIN` ou `SUPERADMIN`.
- Arquivo que já existe na plataforma (ex.: upload ad-hoc feito no chat) não
  precisa de novo upload — use `POST /v1/repositories/:id/files/promote` com
  `{ "projectFileId": "<uuid>" }`, que vincula E dispara a indexação completa
  (idempotente).
- Fontes externas (Google Drive, etc.) podem abastecer o repositório de forma
  contínua via `/v1/repositories/:id/sources` — fora do escopo deste guia.

### 4.3 Vincular ao especialista (fechar o ciclo do RAG)

```bash
curl -X POST "https://zeus.adalink.app/v1/specialists/$SPECIALIST_ID/repositories" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"repositoryId\": \"$REPO_ID\"}"
```

Os arquivos do repositório passam a compor o escopo RAG do especialista nas
conversas pelo chat do Adaflow — **não** nas feitas pelo seu app via
`assistant:<uuid>`, onde o RAG ainda não é aplicado (seção 3.2). Respostas:
`409` se já vinculado; `404` se o repositório não for visível para o usuário
(anti-IDOR — a inexistência não é revelada).

---

## 5. Governança e trilha de auditoria

O Adaflow registra os passos dos usuários logados e exibe tudo no módulo
**Governança**. Com esta superfície, o seu app entra na mesma trilha: cada
passo de negócio ("contrato aprovado", "proposta enviada") aparece junto da
atividade nativa, identificado como `App: <nome do seu app>`, e conta na
atividade diária do usuário.

### Registrar eventos (qualquer usuário autenticado)

`POST /v1/audit/events` (single) e `POST /v1/audit/events/batch` (até 50,
aceite parcial). Respostas `202`. Idempotente por `eventId` — reenvios contam
como `deduplicated`/`duplicated`, nunca duplicam a trilha.

```bash
curl -X POST "$GATEWAY/v1/audit/events" \
  -H "Authorization: Bearer $JWT" -H 'content-type: application/json' \
  -d '{
    "app": "meu-app-vendas",
    "eventId": "7f6e5d4c-...",
    "action": "app.contrato.aprovado",
    "actionLabel": "Contrato aprovado",
    "resource": "Contrato",
    "severity": "info",
    "metadata": { "numeroContrato": "2026-0042" }
  }'
```

Regras do contrato:

- `action` DEVE usar o namespace reservado `app.<dominio>.<verbo>` (lowercase).
- `app` é o slug estável do seu app (lowercase, hífens) — vira o
  `sourceService: app:<slug>` na trilha. Com app token, deve bater com o
  `app_id` do token (403 em divergência).
- `organizationId`/usuário NUNCA vão no body — vêm da credencial validada
  pelo gateway. `metadata` tem cap de 4KB e não pode conter PII/segredos.
- `occurredAt` aceita até 7 dias no passado (backfill curto) e 5 min no futuro.
- Rate limit: 300 req/min por organização (flag `limit.rateLimit.auditIngest`).

### Via SDK (recomendado)

```ts
// Browser: tracker buffered (flush por lote/intervalo, retry, keepalive)
const tracker = client.governance.tracker({ app: 'meu-app-vendas' });
tracker.track({ action: 'app.contrato.aprovado', resource: 'Contrato', actionLabel: 'Contrato aprovado' });

// Server-side / evento crítico: envio imediato awaitável
await client.governance.track({ action: 'app.contrato.aprovado', resource: 'Contrato' }, { app: 'meu-app-vendas' });
```

No browser, roteie pelo proxy do seu app (`/api/adaflow/[...path]` com
allowlist — ver template NextJS): sem CORS e o gateway não é exposto.

### Sessão e page-views

`startSessionTracking(client)` liga o tracking automático: heartbeat 60s só
com a aba visível, session-end no fechamento (`fetch keepalive` — sendBeacon
não carrega o header Authorization), `handle.pageView(path)` no route-change.
Alimenta o tempo ativo e a contagem de sessões do usuário na Governança.

### Ler a trilha (admin)

`GET /v1/audit/logs` (cursor, filtros; `sourceService=app:<slug>` filtra o seu
app), `/v1/audit/stats`, `/v1/audit/users/:userId/timeline`,
`/v1/audit/governance/overview`, `/v1/audit/logs/export` (CSV). Exigem usuário
com permissão `platform.audit.read` — 403 = sem acesso (mostre aviso amigável,
não erro). O retorno de listagens traz `partial`/`failedSources` quando alguma
fonte do fan-out falhou — sinalize na UI. No SDK: `client.governance.listLogs()`
e afins.

## 6. Referências

| Recurso | Onde |
|---|---|
| Doc completo da API OpenAI-compatible | [docs/OPENAI-COMPAT.md](./OPENAI-COMPAT.md) |
| Controller de agentes autônomos | `apps/agents-service/src/infrastructure/modules/agents/agents.controller.ts` |
| Controller de especialistas (`GET /v1/specialists`) | `apps/document-service/src/infrastructure/http/controllers/specialist.controller.ts` |
| Controller de repositórios (criação, presign, confirm) | `apps/document-service/src/infrastructure/http/controllers/repository.controller.ts` |
| Roteamento de prefixos no gateway | `apps/api-gateway/src/proxy/proxy.service.ts` |
| App tokens (criação/rotação) | `apps/api-gateway/src/app-tokens/app-tokens.controller.ts` |
| Página de handoff do Adaflow (frontend) | `Adalink-Agents-Pipeline/apps/web/src/app/(auth)/sso/handoff/page.tsx` |
| Validação de destino do handoff | `Adalink-Agents-Pipeline/apps/web/src/features/auth/lib/is-allowed-sso-redirect.ts` |
| Cenários E2E do handoff | `Adalink-Agents-Pipeline/.claude/skills/regression-test/SKILL.md` — seção 33 |
