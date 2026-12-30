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
| **Especialistas via `assistant:<uuid>`** (seção 3.2) | Conversar com um especialista da organização — com skills, conectores, tools MCP, memória server-side, RAG do especialista e governança | JWT do usuário (preferido) ou app token |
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

   > **CORS para `*.adalink.app`** (**disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**). Hoje o
   > gateway libera `*.adalink.ai`, o `CORS_ORIGIN` e os domínios próprios
   > cadastrados das organizações; um app em `*.adalink.app` chamando essas rotas
   > direto do navegador falha no preflight, e por isso passa pelo proxy. Depois
   > do deploy, o gateway libera `https://<app>.adalink.app` (um subdomínio, só
   > https) direto do navegador **só** nessas três rotas, cada uma com o próprio
   > método e **sem credenciais**: chame com `credentials: 'omit'`, autenticando
   > pelo código no corpo ou pelo `Authorization: Bearer`. As demais rotas seguem
   > o CORS de sempre. Com a sessão de 7 dias no backend do app
   > (`backendSession` + `createSsoSessionProxy`), nada muda: a troca e a
   > renovação continuam saindo do servidor do app.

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

### Para qual app o token foi emitido (claim `azp`)

> **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**, e só depois que o ambiente ligar
> `JWT_AUTHORIZED_PARTY_ENABLED` no user-service (desligada por padrão, até o
> gateway que reconhece a claim estar no ar). Até lá, nenhum JWT traz `azp`.

Todo JWT da plataforma sai com o mesmo `iss` e o mesmo `aud` (os dois iguais à
URL do Adaflow; não mude a sua checagem de `aud`). Para o app saber que o token
foi emitido para ele, e não para outro app integrado, o JWT renovado pela
sessão `sso-app` (`GET /v1/auth/token`, passo 6) traz a claim OIDC **`azp`**
(*authorized party*) com a **origem** do `redirect-url` validado no handoff
(`https://meuapp.adalink.app`, sem caminho). O app recusa o JWT cujo `azp`
exista e seja diferente da própria origem:

```ts
const verifier = createJwtVerifier({
  jwksUrl: process.env.ADAFLOW_JWKS_URL!,
  issuer: process.env.ADAFLOW_JWT_ISSUER,
  authorizedParty: 'https://meuapp.adalink.app', // recusa azp de outro app; aceita sem azp
});
const identity = await verifier.verify(token); // identity.authorizedParty traz a origem
```

- O pedido do código (`POST /v1/auth/partner/handoff`, feito pela página de
  handoff do Adaflow) passa a devolver também `token`, um JWT com o mesmo
  `azp`, para a página entregar no `#sso_token=` no lugar do JWT do próprio
  Adaflow. Até a página do Adaflow passar a usá-lo, o `#sso_token` continua
  chegando sem `azp`.
- Aceite token **sem** `azp` por enquanto e recuse só o `azp` **diferente**:
  sessões abertas antes da claim não têm a origem. Depois que a claim estiver
  ligada há mais de 7 dias (o prazo da sessão), o app pode exigir `azp`.
- O JWT da sessão do navegador do Adaflow e o da credencial restrita do app
  parceiro não têm `azp`.

### Aviso de saída e de troca de papel (webhook da organização)

> **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**, inclusive o encerramento das sessões
> descrito no fim desta seção. Até lá, o app só descobre a saída no próximo login, e a sessão
> `sso-app` de 7 dias segue renovando o JWT de quem saiu.

O app que entra pelo SSO não precisa esperar o próximo login para saber que a
pessoa saiu da organização ou mudou de papel: a organização cadastra um
**webhook de saída** e o Adaflow avisa na hora.

**Cadastro** (JWT de quem tem `organizations.settings.update`, por padrão ADMIN;
leitura com `organizations.settings.read`). Tudo vale só para a organização do
token:

```bash
POST /v1/organizations/current/webhooks
{"url": "https://meuapp.adalink.app/hooks/adaflow",
 "events": ["organization.member.removed", "organization.member.role.changed"],
 "description": "Meu app (produção)"}
# 201 {"id": "...", "url": "...", "events": [...], "enabled": true,
#      "secret": "whsec_..."}   <- só nesta resposta: guarde no app

GET    /v1/organizations/current/webhooks          # lista, sem o segredo
PATCH  /v1/organizations/current/webhooks/:id      # url, events, description, enabled
DELETE /v1/organizations/current/webhooks/:id      # descarta as entregas pendentes
```

- A URL precisa ser **https pública** (sem IP interno, sem `localhost`, sem
  usuário e senha). O endereço é conferido no cadastro e de novo a cada envio.
- O webhook só recebe os tipos que listou em `events` (catálogo fechado: os
  dois abaixo). Até 10 webhooks por organização (o 11º responde `409`).

**Eventos.** O corpo é JSON, sem e-mail nem nome (identifique a pessoa pelo
`userId`, que é o `sub` do JWT que o app já recebeu):

```json
{"id": "0193f1c2-...", "type": "organization.member.removed",
 "occurredAt": "2026-12-18T12:00:00.000Z",
 "data": {"organizationId": "...", "userId": "...", "previousRole": "MEMBER",
          "reason": "removed"}}

{"id": "0193f1c3-...", "type": "organization.member.role.changed",
 "occurredAt": "2026-12-18T12:05:00.000Z",
 "data": {"organizationId": "...", "userId": "...", "previousRole": "ADMIN",
          "role": "MEMBER"}}
```

`reason` é `removed` (um administrador tirou a pessoa) ou `transferred` (ela foi
movida para outra organização). Para o app os dois significam o mesmo: o acesso
naquela organização acabou.

**Verificação.** Cada POST traz:

| Header | Valor |
|---|---|
| `X-Adalink-Signature` | `sha256=<hex>`, HMAC-SHA256 do **corpo cru** com o segredo |
| `X-Adalink-Event-Id` | id do evento (o mesmo `id` do corpo) |
| `X-Adalink-Event-Type` | tipo do evento |

```ts
import { AdaflowWebhookError, verifyWebhook } from '@adaflow/sdk'; // 0.10 ou mais novo

export async function POST(request: Request) {
  try {
    const event = await verifyWebhook({
      rawBody: await request.text(), // o corpo cru, antes de qualquer parse
      signature: request.headers.get('x-adalink-signature'),
      secret: process.env.ADAFLOW_WEBHOOK_SECRET!,
    });
    await registrarUmaVez(event.id, event); // índice único em event.id
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof AdaflowWebhookError) return new Response(null, { status: err.status });
    throw err;
  }
}
```

**Entrega "ao menos uma vez".** Responda `2xx` rápido (o envio desiste em 10
segundos). Falha volta para a fila com espera crescente (1 min, 5 min, 30 min,
2 h, 6 h, 12 h, 24 h) e, esgotada, a entrega fica como falha. Só `410 Gone`
encerra na hora. Como a mesma entrega pode chegar mais de uma vez, **guarde o
`id` e descarte repetição**. A ordem entre eventos não é garantida: compare o
`occurredAt` se precisar.

**O que o Adaflow já faz sozinho na remoção.** As sessões de credencial
restrita da pessoa **naquela organização** (a `sso-app` de 7 dias do passo 6,
a do app parceiro e a de CLI) são encerradas na mesma operação: o próximo
`GET /v1/auth/token` do app responde `401`. Na troca de papel, a próxima
renovação do JWT já sai com o papel novo. O webhook serve para o app agir antes
disso (derrubar a sessão própria dele, limpar cache de permissão).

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

## 3. Modelos e especialistas

> **Modelo direto passa pelo Adalink AI Router**, com o `@adaflow/router-sdk`: veja o
> [roteiro de migração](./MIGRACAO-ROUTER.md). O `/v1/openai` fica para
> **especialistas** (`assistant:<uuid>`), que o Router não atende. Modelo do catálogo no
> `/v1/openai` ainda funciona, mas não use em código novo. O que está abaixo sobre esse
> uso serve para manter apps que ainda não migraram.

### 3.0 API OpenAI-compatible (`/v1/openai/*`)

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
    (detalhado abaixo). `assistant:<slug>` (slug de especialista de
    plataforma ou `externalId` do especialista provisionado pelo app) é
    **disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**.
- **Billing e governança valem integralmente**: saldo de créditos,
  model-policy e allowlist por centro de custo; cada turno emite
  `usage.recorded` (`metadata.source: 'openai-compat'`). Consumo em
  `GET /v1/usage`, saldo em `GET /v1/wallet`.

> ⚠️ **Antes de migrar uma chamada de LLM para esta rota**, confira o contrato:
> `response_format` (`text`, `json_object` e `json_schema`) é aplicado, e
> imagem entra como `image_url` com `data:` URL na última mensagem `user`.
> Qualquer campo fora do contrato responde `400 unsupported_parameter` com o
> nome do campo (antes era descartado em silêncio). Hoje `tools` e
> `tool_choice` também respondem `400 unsupported_parameter`, e imagem por URL
> `https` e PDF respondem `400`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**:
> `tools`/`tool_choice`/`parallel_tool_calls` com modelo do catálogo, PDF como
> parte `file` e imagem por URL `https://` (abaixo e na seção 3.4). Detalhes em
> [OPENAI-COMPAT.md](./OPENAI-COMPAT.md).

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

> **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: os três recursos abaixo.

**Imagem por URL.** Além de `data:` URL, `image_url.url` aceita `https://`
público: a plataforma baixa a imagem com proteção contra SSRF (endereço interno,
`http://`, redirect para fora de `https://`, tipo ou tamanho errado viram 400).
Detalhes em [OPENAI-COMPAT.md](./OPENAI-COMPAT.md#imagens-na-mensagem).

**PDF na mensagem.** A última mensagem do usuário aceita a parte `file` do
contrato OpenAI (`{"type":"file","file":{"filename":"x.pdf","file_data":"data:application/pdf;base64,..."}}`),
até 5 PDFs de 10 MB, somando com as imagens no teto de 12 MB. O texto do PDF
passa pelo DLP de entrada, e modelo sem PDF nativo é trocado como na imagem.
Detalhes em [OPENAI-COMPAT.md](./OPENAI-COMPAT.md#pdf-na-mensagem).

**Ferramentas do próprio app (function calling).** Com modelo do catálogo, o
app pode mandar `tools` (e `tool_choice`/`parallel_tool_calls`) no contrato
clássico da OpenAI: o modelo decide chamar, a resposta devolve
`message.tool_calls` com `finish_reason: "tool_calls"`, o app executa a
ferramenta do lado dele e manda o resultado numa mensagem `role: "tool"` no
próximo request, com o histórico inteiro. A plataforma nunca executa essas
ferramentas. Saldo, política de modelo, `usage.recorded` (por ida e volta) e o
DLP de entrada (também sobre o resultado da ferramenta e os argumentos) valem
como em qualquer turno. Nesta versão não funciona com `assistant:<uuid>`,
`chat_id`, stream AG-UI nem turno retomável (400 `unsupported_parameter`).
Detalhes e limites em [OPENAI-COMPAT.md](./OPENAI-COMPAT.md#ferramentas-do-app-tools-function-calling).

```ts
const tools = [
  {
    type: 'function' as const,
    function: {
      name: 'buscar_pedido',
      description: 'Busca um pedido pelo número',
      parameters: { type: 'object', properties: { numero: { type: 'string' } }, required: ['numero'] },
    },
  },
];
const messages: OpenAI.ChatCompletionMessageParam[] = [{ role: 'user', content: 'Como está o pedido 4512?' }];

const first = await client.chat.completions.create({ model: 'anthropic/claude-sonnet-4.6', messages, tools });
const call = first.choices[0].message.tool_calls?.[0];
if (call) {
  messages.push(first.choices[0].message);
  const resultado = await buscarPedido(JSON.parse(call.function.arguments)); // executa no app
  messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(resultado) });
  const second = await client.chat.completions.create({ model: 'anthropic/claude-sonnet-4.6', messages, tools });
  console.log(second.choices[0].message.content);
}
```

### 3.1 Quando usar o Router vs a API de assistants

A escolha é uma decisão de **onde vive a
inteligência do agente**:

> **O agente vai ser usado no Adaflow e/ou em outros projetos, ou precisa de
> conectores, tools MCP ou memória?** Crie o especialista **no Adaflow** e
> converse com ele pela API de assistants (`model: "assistant:<uuid>"`).
>
> **É uma chamada genérica e pontual a uma LLM** (ex.: classificar um texto)?
> Use o Router, com o `@adaflow/router-sdk`.

| Critério | API de assistants (`assistant:<uuid>`) | Router (modelo direto) |
|---|---|---|
| Onde o agente é definido | **No Adaflow** (prompt, modelo, bases, skills) — fonte única, reutilizado pelo Adaflow e por todos os apps integrados | No código do seu app (o prompt vai no `messages[]` de cada request) |
| RAG (bases de conhecimento) | Sim, quando o especialista tem `ragEnabled` — as bases vinculadas são consultadas também por API (ver seção 3.2) | Não |
| Conectores, skills e tools MCP | Sim — ferramentas do especialista, executadas server-side, com gate de aprovação | Não (mas o app pode mandar as próprias ferramentas em `tools`, executadas por ele) |
| Memória / histórico | Sim — `chat_id` reidrata a conversa do especialista server-side | Não guarda histórico: o app envia as mensagens anteriores |
| Manutenção do prompt | Central, no Adaflow — ajustes valem para todos os apps sem deploy | Cada app mantém (e versiona) o próprio prompt |
| Casos típicos | Assistente de vendas embutido no seu app, copiloto de suporte, qualquer agente que também atende usuários pelo Adaflow | Classificação, extração de campos, sumarização, tradução, moderação — transformações pontuais de texto |

Exemplos concretos:

- *"Preciso classificar tickets em `urgente | normal | baixo`"* → Router:
  `model: "anthropic/claude-haiku-4.5"` com o prompt de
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

> **RAG vale por API.** Nas chamadas `assistant:<uuid>` vale o `ragEnabled`
> do especialista: com ele ligado, as bases de conhecimento vinculadas (seção 4)
> são consultadas, como no chat da UI. Especialista com `ragEnabled: false`
> continua sem RAG.

**Passo 1 — descobrir o especialista.** Hoje os especialistas não aparecem em
`GET /v1/openai/models`; liste-os pela API da plataforma. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**:
`GET /v1/openai/models` lista, depois do catálogo, os especialistas que a
credencial pode usar como `assistant:<uuid>` (com `name` e `description`), com a
mesma visibilidade da conversa.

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

Use o `id` (UUID) retornado como `assistant:<uuid>`. **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**:
`model` aceita também `assistant:<slug>`, com o slug de um especialista de
plataforma ou o `externalId` com que o app criou o especialista da pessoa
(`PUT /v1/specialists/external/:externalId`), por exemplo
`assistant:elos:elo-42`. Assim o app não precisa guardar o UUID. Especialista da
organização criado pela tela não tem slug: use o UUID.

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
servidor do app** (para especialista; com modelo direto, use a chave do Router, com os
mesmos cuidados):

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
| Imagem na mensagem | Suportado como `data:` URL (PNG, JPEG, WEBP, GIF; até 5 por mensagem, 5 MB cada, 12 MB no total), só na última mensagem `user`. URL `https://` pública: **disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)** (download no servidor com proteção contra SSRF) | Envie em base64; depois do deploy, pode mandar a URL `https://`. Modelo sem visão é trocado por um com visão. |
| PDF na mensagem | **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: parte `file` com `data:application/pdf;base64,...`, até 5 PDFs de 10 MB, no mesmo teto de 12 MB das imagens, com o texto passando pelo DLP | Até o deploy: extraia o texto no app, ou suba o PDF num repositório de conhecimento do especialista (seção 4) e use o RAG. Depois: mande o PDF na última mensagem `user`. |
| `tools` definidas pelo app | **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: `tools`/`tool_choice`/`parallel_tool_calls` só com modelo do catálogo, sem `chat_id`, AG-UI nem turno retomável; o app executa a ferramenta | Ferramenta que lê ou escreve dados do app, usada também no chat do Adaflow: exponha como servidor MCP de um especialista (seção 3.2): é o caminho do chat e dos agentes do Adaflow, usado por Elos, Rabisco e Equilibra. O servidor MCP precisa de URL pública (`streamable-http` ou `sse`); a ferramenta tem até 60 s; permissão negada volta como resultado `isError` com o motivo. Ferramenta que só faz sentido dentro do app, numa chamada a modelo do catálogo: `tools` depois do deploy. |

**Aprovação humana e saída estruturada.** A pausa para aprovação de ferramenta
só existe no stream AG-UI (`stream_options.event_format: "ag-ui"`). Hoje o
AG-UI recusa `response_format`: separe a extração com `response_format` numa
chamada e a conversa que age com ferramentas e aprovação em outra.
**Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**: o AG-UI aceita `response_format` junto com a
aprovação. Ferramentas e pedidos de aprovação chegam ao vivo, o texto é retido
e, no fim do turno (depois da aprovação), sai uma mensagem com o JSON inteiro
seguida de `CUSTOM` `structured_output`; fora do formato, `RUN_ERROR` com
`code: "structured_output_invalid"`. Aí o app que precisa de aprovação e de
JSON faz uma chamada só. Detalhes em
[OPENAI-COMPAT.md](./OPENAI-COMPAT.md#saída-estruturada-response_format).

Ao migrar uma pipeline, **teste com um caso em que o formato importa** (um
schema com enum ou campo obrigatório) — um teste feliz em que o modelo "por
acaso" responde JSON não prova nada.

### 3.5 Ferramentas MCP do app: DLP e lista de ferramentas

> **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**. Até lá, as regras DLP da organização
> não passam pelos argumentos nem pelo resultado das ferramentas MCP, e a lista
> de ferramentas some do cache depois de 10 minutos sem uso.

**DLP nas ferramentas MCP.** As regras DLP da organização (Segurança → DLP)
valem também para as ferramentas MCP, nos dois sentidos: o que o modelo manda
para o servidor MCP do app e o que o servidor devolve para o modelo. Não há
configuração no app: vale o que a organização já marcou em cada regra.

| Ação da regra | Argumentos (indo para o servidor) | Resultado (voltando ao modelo) |
|---|---|---|
| Bloquear | A chamada **não chega** ao servidor | O servidor executa, mas o resultado é descartado |
| Mascarar | O servidor recebe o trecho como `[REDACTED:TIPO]` | O modelo recebe o trecho como `[REDACTED:TIPO]` |
| Só alertar | Passa igual; o incidente é registrado | Passa igual; o incidente é registrado |

- No bloqueio, a ferramenta volta com `errorCode: "MCP_DLP_BLOCKED"` e uma
  frase em português dizendo se ela rodou ou não. O modelo explica ao usuário
  sem repetir o dado e não tenta de novo com os mesmos dados.
- Só os **valores** do JSON passam pelo DLP. Os nomes dos campos, o base64 de
  imagem e de áudio e o `blob` de recurso ficam de fora. A máscara troca o
  trecho dentro do valor e mantém a estrutura: um número mascarado chega como
  texto.
- O switch "permitir dados sensíveis na geração" vale como no chat: Mascarar
  passa sem mascarar (só registra). Bloquear continua bloqueando.
- Cada ocorrência vira um incidente DLP com `resourceType` `McpToolCall`
  (argumentos) ou `McpToolResult` (resultado) e `resourceId`
  `<serverId>:<nome da ferramenta>`. A trilha `mcp.tool.executed` leva o que
  o DLP fez (`metadata.dlp`) sem o conteúdo.
- A aprovação humana acontece antes do DLP: quem aprova vê os argumentos como o
  modelo mandou, e o DLP é aplicado no envio. Um argumento bloqueado não sai
  nem depois de aprovado.
- O guard de DLP é dependência obrigatória do executor de ferramentas MCP: sem
  ele, o serviço não sobe, em vez de rodar sem DLP em silêncio. Se o serviço de
  DLP estiver fora, a chamada segue sem DLP, como no resto da plataforma; com
  `DLP_FAIL_CLOSED=true`, ela é bloqueada. `MCP_TOOL_DLP_ENABLED=false`
  (agents-service) desliga só este ponto.
- **Para o servidor MCP do app:** não dependa de receber o dado sensível em
  claro. Um campo pode chegar como `[REDACTED:CPF]`. Valide e devolva um erro
  de argumento legível (o modelo corrige a chamada no mesmo turno) em vez de
  falhar sem explicação.

**Lista de ferramentas em cache.** A plataforma guarda a lista de ferramentas
de cada servidor MCP por 10 minutos. Passado esse prazo, a lista vencida ainda
serve o turno na hora e a busca nova sai em segundo plano, por até 24 horas
(`CHAT_MCP_MAX_STALE_SEC` no chat-service; `0` volta ao comportamento
anterior). Só o primeiro acesso, ou o servidor parado mais que a janela, ainda
espera a listagem (até 5 s); no estouro, o turno segue sem as ferramentas MCP.
Mudança no servidor (criado, alterado, desligado, removido) invalida a lista
na hora, e a execução de cada ferramenta continua passando pelo gate de
visibilidade e pelo estado do servidor. Para o app: mantenha o `tools/list` do
servidor MCP rápido, e lembre que ferramenta nova só aparece depois da
revalidação ou de uma mudança no cadastro do servidor.

---

## 4. Repositórios de conhecimento — criar e subir documentos

Repositórios são bases de arquivos reutilizáveis que abastecem o RAG dos
especialistas. O fluxo recorrente de um app integrado é: criar o repositório,
subir os documentos do cliente e vinculá-lo a um especialista — a partir daí
as conversas com esse especialista, no chat do Adaflow e pela API, respondem com
base nesses documentos.

> As conversas feitas pelo seu app via `assistant:<uuid>` consultam as mesmas
> bases quando o especialista está com `ragEnabled` ligado (seção 3.2).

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

#### Só guardar o arquivo, sem ler

App que usa a plataforma como armazenamento envia `skipIndexing: true` no
`POST /v1/documents/presign` **e** no `POST /v1/documents/confirm`: o arquivo fica guardado, sem extração
nem indexação. No SDK, `documents.upload({ ..., skipIndexing: true })` faz os dois.
Só nesse envio, e sem `projectId`, entram também `image/heic`, `image/heif`, `audio/aac` e
`application/x-step` (IFC). A plataforma não lê esses tipos: não há texto, transcrição nem busca, e
reprocessar não muda isso. Em qualquer outro envio eles continuam recusados com `415`.

O arquivo sem projeto pode ser aberto por qualquer pessoa da organização que tenha o id. Se o app tem
permissões próprias, confira-as antes de pedir a URL e não mande o id ao navegador.

> HEIC, HEIF, AAC e IFC já entraram na homologação. Em produção, até a publicação de lá, `415`.

### 4.3 Vincular ao especialista (fechar o ciclo do RAG)

```bash
curl -X POST "https://zeus.adalink.app/v1/specialists/$SPECIALIST_ID/repositories" \
  -H "Authorization: Bearer $ADALINK_JWT" \
  -H "Content-Type: application/json" \
  -d "{\"repositoryId\": \"$REPO_ID\"}"
```

Os arquivos do repositório passam a compor o escopo RAG do especialista nas
conversas pelo chat do Adaflow e nas feitas pelo seu app via
`assistant:<uuid>`, quando o especialista tem `ragEnabled` (seção 3.2). Respostas:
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
  Para app integrado são 90 dias (seção 6.4, na homolog).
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
allowlist só das rotas de auditoria): sem CORS e o gateway não é exposto.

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

## 6. Recursos novos da plataforma para apps

> **Disponível na homolog; na produção, só depois da próxima promoção da plataforma.**
> Em produção, até lá, essas rotas não existem ou recusam os campos novos. O `@adaflow/sdk` 0.11
> tem método para todas, menos a de mídia, que chega na versão seguinte (tabela abaixo): use-o no servidor do app, com a credencial indicada em cada uma.

| Preciso de | Use | Método do SDK | Credencial | Escopo |
|---|---|---|---|---|
| Manter as instruções do especialista no repositório do app | `PUT /v1/integrated-apps/specialists/:key` (6.1) | `app.syncSpecialist` | sessão `sso-app` | `specialists:own-app` |
| Mandar à IA um PDF que já está na plataforma | `file_id` no chat (6.2) | `chat.create`, com `documentPart(id)` | sessão `sso-app` | `chat` e `knowledge` |
| Conferir em que página está um trecho citado | `GET /v1/documents/:id/text` (6.2) | `documents.text`, `documents.allText` | sessão `sso-app` | `knowledge` |
| Avisar uma pessoa pelo sino e por e-mail, inclusive de madrugada | `POST /v1/app-notifications` (6.3) | `app.notify` | app token | `notifications:send` |
| Registrar na trilha o que uma rotina fez, ou um evento atrasado | `POST /v1/audit/events` (6.4) | `governance.track`, com `actorType: "system"` | sessão `sso-app` ou app token | `audit.ingest` |
| Saber se o app está habilitado e se a pessoa o administra | `GET /v1/integrated-apps/current` (6.5) | `app.current` | sessão `sso-app` | `apps:current` |
| Gerar imagem ou vídeo | `/v1/integrated-apps/media` (6.6) | `media.*` | sessão `sso-app` | `media:own-app` |
| Transcrever áudio curto | `POST /v1/voice/stt` (6.7) | `voice.transcribe` | sessão `sso-app` | `voice:dictation` |

Quem já estava logado antes de um escopo existir recebe `403 SCOPE_REQUIRED`: a pessoa precisa entrar
de novo.

### 6.1 O app mantém o próprio especialista

`PUT /v1/integrated-apps/specialists/:key` cria ou atualiza o especialista do
app com as instruções versionadas no repositório dele. O dono é **o app**: o
especialista é achado pela organização, pela origem do app no token (`azp`) e
pela chave. Não há id na rota, então um app nunca alcança o de outro, e trocar
o domínio do app troca a identidade (o especialista antigo fica, sem vínculo).

```http
PUT /v1/integrated-apps/specialists/proposal-writer
Authorization: Bearer <JWT da sessão sso-app>

{ "name": "Redator", "description": "Escreve propostas", "instructions": "..." }
```

- **Corpo**: `name` (até 100), `description`, `instructions` (até 60.000),
  `model` e `ragEnabled` opcionais (omitidos não são alterados; na criação valem
  `adalink/auto` e `false`), `tools` (abaixo) e `replace` (padrão `false`).
  Outros campos são ignorados: ligar conector ou MCP e visibilidade são da tela.
- **Resposta**: `201` ao criar e `200` nos demais casos, com
  `{ id, key, outcome, changedFields, tools, visibility, status }`. `outcome` é
  `created`, `updated` ou `unchanged` (nada gravado: pode chamar a cada
  publicação).
- **Nasce ativo e privado.** Quem criou publica pela tela, uma vez; as
  atualizações do app não mexem na visibilidade.
- **Permissão da pessoa**: criar exige `specialists.create`; atualizar segue a
  regra da tela (instruções exigem `specialists.prompt.edit`, modelo concreto
  exige `specialists.model.select`). Sincronize na sessão de um administrador e
  trate o `403` como "nada a fazer" nas demais.

**Ferramentas do especialista (`tools`).** Sem o campo, o especialista nasce com
todas as ferramentas do chat, e a descrição delas vai em toda chamada: numa
medição de homologação, a mesma pergunta custou 135.641 tokens de entrada assim
e 9.597 no modelo direto. Declare só o que o app usa:

| Valor | Efeito |
|-------|--------|
| omitido | não muda a escolha gravada (na criação, vale o padrão: todas) |
| `[]` | nenhuma ferramenta |
| `["query_document", "query_spreadsheet"]` | só essas; é a lista completa, não um acréscimo |
| `null` | desfaz a escolha e volta ao padrão |

- A lista **só reduz**. Permissões da pessoa, flags da organização e o que está
  desligado na tela continuam valendo; pedir uma ferramenta que o turno não teria
  não a cria.
- `connectors` mantém os conectores e MCP que a pessoa e a organização
  configuraram. Sem ele, saem todos.
- Identificadores: `connectors`; `search_knowledge_base`, `query_document`,
  `query_spreadsheet`, `find_row`, `query_data`, `view_attachment`; `web_search`,
  `fetch_url`, `deep_research`; `create_artifact`, `edit_artifact`,
  `update_artifact`, `generate_long_document`, `extend_long_document`,
  `edit_long_document_section`, `remove_long_document_section`,
  `rewrite_long_document`, `generate_long_presentation`,
  `edit_long_presentation_slide`, `remove_long_presentation_slide`,
  `generate_long_kanban`, `generate_long_sheet`, `build_artifact_from_source`
  (só com `connectors`), `read_artifact`, `export_artifact`, `generate_file`,
  `generate_image`; `save_memory`, `edit_memory`, `remove_memory`,
  `delete_memories_by_query`, `list_my_memories`; `get_analytics_metric`,
  `get_business_parameter`; `workspace_list`, `read_file`, `write_file`,
  `search_files`, `edit_file`, `publish_file`, `run_python`, `bash`,
  `clone_repository`, `push_branch`, `browser_check`; `ask_user`,
  `show_page_image`, `download_page`. A fonte é `SPECIALIST_APP_TOOLS`, em
  `libs/shared/domain/src/catalog/specialist-app-tools.catalog.ts`.
- **Documento longo**: sem `query_document`, um anexo grande demais para ir
  inteiro na mensagem não é lido por completo. App que manda documento longo
  mantém `query_document` (e `query_spreadsheet` para planilha).
- Vale em toda conversa com o especialista (API, tela, WhatsApp), menos em tarefa
  de squad. O que é da execução continua: transferir para atendente no WhatsApp,
  caderno da rotina, plano e sessão de trabalho na tela. A mudança chega ao chat
  em até 5 minutos.

| Erro | Quando |
|------|--------|
| `400 INTEGRATED_APP_SPECIALIST_TOOL_UNKNOWN` | `tools` tem identificador fora do catálogo; a mensagem cita quais e nada é gravado |
| `400` | chave fora de `^[a-z0-9][a-z0-9._-]{0,99}$`, corpo ou modelo inválido |
| `403 INTEGRATED_APP_IDENTITY_REQUIRED` | token sem `azp`, ou que não é da sessão `sso-app` |
| `403 INTEGRATED_APP_SPECIALIST_CREATE_FORBIDDEN` | a pessoa não tem `specialists.create` |
| `403 SPECIALIST_MODEL_SELECTION_FORBIDDEN` | modelo concreto sem a permissão |
| `403 SCOPE_REQUIRED` | sessão aberta antes deste escopo existir: a pessoa entra de novo |
| `409 INTEGRATED_APP_SPECIALIST_EDITED` | uma pessoa editou na tela um campo que o app quer gravar; `conflictingFields` diz quais |
| `409 INTEGRATED_APP_SPECIALIST_DELETED` | o especialista foi excluído na organização |

Nos dois `409`, repita com `replace: true` **só depois de uma confirmação da
pessoa**. A rota depende de `JWT_AUTHORIZED_PARTY_ENABLED` ligada no ambiente:
sem ela nenhum token traz `azp` e toda chamada responde
`INTEGRATED_APP_IDENTITY_REQUIRED`.

### 6.2 Documento por id e texto por página

Documento já enviado à plataforma vai ao chat por
`{"type":"file","file":{"file_id":"<uuid>"}}`, sem reenviar os bytes, e
`GET /v1/documents/:id/text` devolve o texto extraído por página, para o app conferir a citação que a
IA fez. Os dois exigem o escopo `knowledge`: só com `chat`, o pedido com `file_id` recebe
403 `insufficient_scope`. Limites, formatos e erros em
[OPENAI-COMPAT.md](./OPENAI-COMPAT.md#documento-já-enviado-file_id).

### 6.3 Avisar pessoas da organização (sino e e-mail)

Para o aplicativo avisar alguém sem contratar provedor de e-mail, inclusive numa rotina noturna,
sem ninguém logado. `POST /v1/app-notifications` no gateway.

**Credencial**: chave de aplicação (`x-ada-token`) com o escopo `notifications:send`, que precisa
estar escrito na chave: chave existente, curinga e sessão de pessoa não valem. A chave identifica o
aplicativo e a organização. Quem cria a chave (`POST /v1/gateway/app-tokens`, com `app_id` e
`scopes: ["notifications:send"]`) precisa da permissão `notifications.broadcast.org` e continuar
ativo na organização: se sair, a chave para de enviar. Uma chave só com este escopo não alcança
nenhuma outra rota. Guarde-a no servidor, nunca no navegador.

```bash
curl -X POST "$GATEWAY/v1/app-notifications" \
  -H "x-ada-token: $ADALINK_NOTIFICATIONS_KEY" \
  -H "Idempotency-Key: vencimentos-2026-12-22-doc-123" \
  -H "Content-Type: application/json" \
  -d '{
    "recipients": ["01926f5e-7c3a-7c3a-8c3a-0123456789cd"],
    "subject": "Contrato vence em 7 dias",
    "text": "O contrato de aluguel vence em 29/12.",
    "link": "https://emdia.adalink.app/documentos/123",
    "channels": ["in_app", "email"]
  }'
```

| Campo | Regra |
|---|---|
| `recipients` | 1 a 25 ids de usuário (nunca e-mail), só membros ativos da organização da chave |
| `subject` | até 150 caracteres, sem endereço de site |
| `text` | até 5000 caracteres, texto simples, sem endereço de site |
| `link` | opcional, `https` em `*.adalink.app`, sem porta nem credencial |
| `channels` | opcional, `in_app` e `email`; padrão, os dois |
| `Idempotency-Key` | obrigatório, 8 a 128 caracteres (`A-Z a-z 0-9 . _ : -`), vale 7 dias |

A resposta é 200 quando ninguém falhou nem foi recusado e **207** quando alguém falhou, recebeu só em
parte ou foi recusado. Leia sempre `recipients`:

```json
{
  "id": "0193...",
  "replayed": false,
  "summary": { "sent": 0, "partial": 1, "skipped": 0, "rejected": 0, "failed": 0 },
  "recipients": [{
    "userId": "01926f5e-7c3a-7c3a-8c3a-0123456789cd",
    "status": "partial", "reason": null, "retryable": true,
    "channels": [
      { "channel": "in_app", "status": "sent", "reason": null, "retryable": false },
      { "channel": "email", "status": "failed", "reason": "email_provider_error", "retryable": true }
    ]
  }]
}
```

- `sent` no e-mail quer dizer aceito pelo provedor, não lido nem entregue na caixa.
- Com `retryable: true`, repita a MESMA chamada com a MESMA chave: só o que falhou é reenviado e a
  cota não é gasta de novo.
- `skipped` é escolha da pessoa (`preference_blocked`) ou regra da organização
  (`organization_policy`), ou pessoa sem e-mail (`no_email`). Não insista.
- `rejected` com `recipient_unavailable` vale para inexistente, inativo e de outra organização, sem
  dizer qual.
- Outros motivos de falha: `directory_unavailable`, `email_not_configured`, `email_rejected` (não
  repetível), `internal_error` e `not_processed` (o tempo da chamada acabou antes dessa pessoa).

Limites: 1000 pessoas por aplicativo, organização e dia (UTC) e, somando todos os aplicativos, o
máximo diário da política de notificações da organização, ou 5000 sem ele. Pessoa recusada também
conta.

| Status | `code` | O que fazer |
|---|---|---|
| 400 | `IDEMPOTENCY_KEY_REQUIRED`, `APP_NOTIFICATION_EMPTY_CONTENT` ou validação | Corrigir a chamada |
| 403 | `SCOPE_REQUIRED`, `KEY_OWNER_LOST_ACCESS` ou sem permissão | Gerar uma chave válida |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | Esperar alguns segundos e repetir |
| 422 | `IDEMPOTENCY_KEY_REUSED` | Usar uma chave nova para outro conteúdo |
| 429 | `APP_NOTIFICATION_DAILY_LIMIT` (`limitedBy`, `limit`, `resetAt`) | Repetir depois de `resetAt` |
| 503 | `APP_NOTIFICATIONS_UNAVAILABLE`, `AUTHZ_UNAVAILABLE` | Repetir com a mesma chave; nada foi enviado |

### 6.4 Evento de auditoria atrasado ou de rotina

Com credencial de app integrado (sessão
`sso-app` ou app token com o app pinado), `POST /v1/audit/events` e `/batch`
aceitam:

- **Entrega tardia**: `occurredAt` de até **90 dias** atrás (as demais
  credenciais continuam em 7 dias; o futuro é sempre no máximo 5 minutos). O
  instante que você declarou é preservado, a plataforma grava quando recebeu
  (`receivedAt`) e o evento com mais de 7 dias sai marcado `lateDelivery: true`.
  Não há campo para pedir isso: é calculado. Além de 90 dias a resposta é `400`
  (no `/batch`, o item vai para `rejected`).
- **Evento de sistema**: `"actorType": "system"` para o que uma rotina fez sem
  pessoa. A trilha mostra "Sistema do app `<slug>`", sem pessoa como autora, e
  guarda em `deliveredByUserId` de quem era a credencial que entregou. Ato de
  uma pessoa continua indo com a credencial **dela** e sem `actorType`. Outra
  credencial que mande `system` recebe `403`.

A idempotência não muda: reenviar o mesmo `eventId` devolve o evento original e
nunca o altera, então gere o `eventId` ao colocar na fila, não ao enviar. A
retenção da trilha da organização conta de `occurredAt`: evento mais velho que a
retenção é aceito e removido na próxima limpeza.

### 6.5 Este app está habilitado? Quem administra?

`GET /v1/integrated-apps/current`,
com a sessão `sso-app` da pessoa e sem parâmetro nenhum:

```json
{
  "organizationId": "0198c9a1-7b6e-7c3a-9f2d-1a2b3c4d5e6f",
  "origin": "https://obra.adalink.app",
  "enabled": true,
  "availability": "ORGANIZATION",
  "canUse": true,
  "canAdminister": false,
  "isOrganizationAdmin": false,
  "app": { "id": "0198c9a1-0000-7c3a-9f2d-1a2b3c4d5e6f", "slug": "obra", "name": "Gestão de Obra" }
}
```

- O app é reconhecido pela **origem gravada na sessão** no handoff, comparada com
  a URL do cadastro em Apps da organização (URL do app, URL publicada ou recurso
  protegido). A origem precisa ser idêntica, inclusive subdomínio e porta.
- `availability`: `ORGANIZATION` (aberto a todos, decisão de administrador ou do
  Marketplace), `RESTRICTED` (times ou concessão `apps.use`) ou `NONE`. Um membro
  pode compartilhar um cadastro com o próprio time: se o seu app só pode abrir
  com aval de administrador, exija `ORGANIZATION` ou peça o acesso controlado.
- `canAdminister` é da pessoa logada: administradora da organização ou com
  `apps.update.any`, e só com o app habilitado. A rota **não** lista quem são os
  administradores nem outros apps. Para a tela de "primeiro acesso" de um app
  ainda não habilitado, use `isOrganizationAdmin`.
- Erros: `403 SCOPE_REQUIRED` (sessão aberta antes do escopo existir, refaça o
  login), `403 INTEGRATED_APP_SESSION_REQUIRED` (credencial que não é `sso-app`),
  `409 INTEGRATED_APP_ORIGIN_UNKNOWN` (sessão sem origem, refaça o login) e `503`
  (`INTEGRATED_APP_CHECK_UNAVAILABLE` ou `AUTHZ_UNAVAILABLE`, tente de novo; nunca
  leia um 503 como "não habilitado").

### 6.6 Imagem e vídeo

> **Disponível na homolog; na produção, só depois da próxima promoção da plataforma.** Cada organização ainda precisa do módulo `module.creative-studio` e das flags
> `creative-studio.integrated-apps` (nasce **desligada**) e `creative-studio.image` ou
> `creative-studio.video`. O ambiente precisa de `JWT_AUTHORIZED_PARTY_ENABLED` ligada.

A geração roda na plataforma, com os créditos, o DLP e as permissões da organização. O app chama do
servidor, com a sessão `sso-app` da pessoa; app token não vale. Use `client.media` do `@adaflow/sdk`
([exemplo](../packages/sdk/README.md#imagem-e-vídeo)).

> **Mídia gerada é ilustração.** Mostre-a sempre com rótulo visível de que foi feita por IA e peça
> conferência humana. Nunca a use como medição, laudo ou prova: mesmo com `referenceMode: "preserve"`, a
> fidelidade à referência é de melhor esforço (`geometryFidelity: "best_effort"`).

| Rota em `/v1/integrated-apps/media` | Método do SDK | Permissão da pessoa |
|---|---|---|
| `GET /capabilities` | `capabilities` | `creative-studio.models.read` |
| `POST /uploads/presign` e `/uploads/:id/confirm` | `uploadReference` (ou `presignUpload` e `confirmUpload`) | `creative-studio.generations.create` |
| `POST /images` | `createImage` | `creative-studio.generations.create` |
| `POST /videos` | `createVideo` | `creative-studio.generations.create` |
| `GET /generations/:id` | `get`, `waitFor`, `download` | `creative-studio.generations.read.own` ou `.any` |
| `GET /generations` | `list` | `creative-studio.generations.read.own` ou `.any` |
| `POST /generations/:id/cancel` | `cancel` | `creative-studio.generations.create` |

- **Referência**: PNG, JPEG ou WebP de até 10 MB, enviada pelo servidor do app, ou uma imagem que o próprio
  app já gerou (`generationId`). URL não é aceita.
- **Imagem**: prompt de até 4000 caracteres e até 4 referências. **Vídeo**: 4, 6 ou 8 s, com quadro inicial
  e final opcionais. Para mais de 8 s, gere trechos usando o quadro final de um como inicial do próximo.
- **`Idempotency-Key`** obrigatória ao criar (8 a 200 caracteres, `A-Z a-z 0-9 . _ : -`). A mesma chave com
  o mesmo corpo devolve a mesma geração; com outro corpo, `409`.
- **Assíncrono, sem webhook**: criar responde `202`. Consulte a cada 3 s (imagem) ou 10 s (vídeo), com
  espera crescente. Passados 30 minutos, a plataforma encerra como `GENERATION_TIMEOUT`.
- **Situações finais**: `completed`, `failed`, `rejected` (moderação), `insufficient_credits` e `canceled`.
  Só `completed` é cobrada. `charged` diz se a cobrança já foi registrada: pode vir `false` logo após
  `completed` e virar `true` instantes ou minutos depois. Não espere por ele para usar o arquivo nem conclua,
  pelo `false`, que foi de graça.
- **Flag desligada**: consultar por id e cancelar continuam funcionando, para o que já começou. Criar, listar,
  enviar referência e capacidades respondem `403`. Módulo, escopo, permissão e dono valem sempre.
- **Resultado**: `output.url` vale 1 hora e dá acesso ao arquivo. Copie-o para o armazenamento do app e não
  registre a URL em log.

| Erro | O que fazer |
|---|---|
| `402 INSUFFICIENT_CREDITS` | Avisar que a organização está sem créditos; nada foi criado |
| `403 SCOPE_REQUIRED` | Sessão aberta antes do escopo: a pessoa sai e entra de novo |
| `403 INTEGRATED_APP_IDENTITY_REQUIRED` | Token sem `azp`, ou que não é da sessão `sso-app` |
| `403 MODULE_NOT_ENABLED` | Módulo desligado na organização |
| `403` sem código | Falta a permissão da pessoa, ou flag desligada (ver abaixo) |
| `403 DLP_BLOCKED` | O prompt foi barrado pela política de dados |
| `404 MEDIA_GENERATION_NOT_FOUND`, `MEDIA_UPLOAD_NOT_FOUND` | Não existe, ou é de outro app, organização ou pessoa |
| `409 IDEMPOTENCY_KEY_IN_PROGRESS` | Pedido igual ainda em preparo: repetir com a **mesma** chave depois do `Retry-After` (o SDK já faz ao criar) |
| `409 IDEMPOTENCY_KEY_CONFLICT` | Usar chave nova para outro conteúdo |
| `409 GENERATION_NOT_CANCELABLE` | Já terminou, ou é imagem em geração |
| `422 REFERENCE_INVALID`, `UNSUPPORTED_PARAMETER`, `MODEL_NOT_AVAILABLE`, `MEDIA_UPLOAD_INVALID` | Corrigir o pedido (`field` diz o campo) com base em `capabilities` |
| `429 TOO_MANY_ACTIVE_GENERATIONS` | Passou de 5 ativas por pessoa ou 10 por app: esperar e repetir com a mesma chave |
| `503 MEDIA_UNAVAILABLE`, ou outro `503` | Repetir com a mesma chave |

**Quem pode gerar.** A pessoa precisa de duas coisas: a liberação dentro do app e a permissão
`creative-studio.generations.create` na Adaflow. O papel member não a tem por padrão; quem administra a
organização pode conceder.

**`403` sem código ao criar.** A plataforma não dá código a esses casos. Consulte `GET /capabilities` com a
mesma pessoa, sem depender do texto da mensagem:

| `capabilities` responde | O que aconteceu |
|---|---|
| `200`, com `image.enabled` (ou `video.enabled`) `true` | Falta a permissão de gerar: a pessoa pede a quem administra a organização na Adaflow |
| `200`, com `enabled: false` | A flag daquele tipo está desligada |
| `403` sem código | Flag de apps integrados desligada **ou** falta de `creative-studio.models.read`: não dá para distinguir. Diga que o recurso não está disponível para a pessoa e oriente a falar com quem administra |

### 6.7 Voz para texto

> **Ainda não confirmado em produção.** A plataforma liberou o escopo `voice:dictation` na sessão
> `sso-app` na branch `homolog` em 29/12/2026.

`POST /v1/voice/stt` transforma um ditado curto em texto, em português, com os créditos da organização da
pessoa conectada. Vai em `multipart/form-data`: `audio` (um arquivo, até 1.000.000 bytes, em WebM, Ogg,
MP4, MP3 ou WAV) e `durationSeconds` (opcional). Devolve `{ transcript, durationSeconds, model }`. Nenhuma
outra rota de `/v1/voice` é aberta ao app. Use `client.voice.transcribe` do `@adaflow/sdk`
([exemplo](../packages/sdk/README.md#voz-para-texto)).

- **Permissão da pessoa**: `chat.voice.use`. O papel member não a tem por padrão; quem administra a
  organização pode conceder.
- **Cobrança** pela duração, inclusive de áudio sem fala. Não há idempotência: repetir cobra de novo.
- **Privacidade**: a rota não grava o áudio nem o texto. O áudio sai para a OpenAI pelo Vercel AI Gateway,
  sem opção de retenção zero no pedido. Avise a pessoa antes de gravar.
- **Conferência**: mostre o texto à pessoa antes de guardá-lo como registro.

| Erro | Quando |
|---|---|
| `400` e `413 VOICE_DICTATION_INVALID_AUDIO` | áudio ausente, vazio, de formato não aceito ou acima do teto |
| `402 VOICE_DICTATION_INSUFFICIENT_CREDITS` | organização sem saldo, ou orçamento da área esgotado |
| `403 SCOPE_REQUIRED` | sessão aberta antes do escopo existir: a pessoa entra de novo |
| `403` sem esse código | falta `chat.voice.use` |
| `429 VOICE_DICTATION_USAGE_LIMIT` | limite de uso da pessoa ou da organização |
| `502 VOICE_DICTATION_FAILED` e `503 VOICE_DICTATION_UNAVAILABLE` | falha do provedor ou serviço indisponível |

## 7. Referências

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
