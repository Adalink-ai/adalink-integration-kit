# @adaflow/sdk

SDK Node/TypeScript oficial para integração com a plataforma Adaflow.
Client tipado sobre o API Gateway: conversa com especialistas, agentes autônomos, repositórios de conhecimento, SSO handoff e
billing. Zero dependências de runtime — usa `fetch` nativo (Node ≥ 18.17 ou
browser).

> Contexto completo das superfícies: [guia de apps integrados](../../docs/INTEGRATED-APPS-GUIDE.md)
> e [contrato OpenAI-compatible](../../docs/OPENAI-COMPAT.md).

## Instalação

```bash
pnpm add @adaflow/sdk
```

## Credenciais

Regra da plataforma: **JWT do usuário logado sempre que há usuário no fluxo**
(a ação fica auditada no usuário real); app token (`x-ada-token`) só para
server-to-server.

```ts
import { AdaflowClient } from '@adaflow/sdk';

// Usuário logado (preferido) — JWT obtido via SSO handoff.
// Aceita função (sincrona/assíncrona) para renovação a cada request.
const client = new AdaflowClient({
  jwt: () => sessionStorage.getItem('adaflow:jwt')!,
});

// Server-to-server — app token, NUNCA exposto no browser.
const s2s = new AdaflowClient({ appToken: process.env.ADAFLOW_APP_TOKEN! });
```

`baseUrl` resolve nesta ordem: valor explícito → env **`ADAFLOW_BASE_URL`** →
default de produção (`https://zeus.adalink.app`). Clientes
private label com API própria só setam a env — zero mudança de código. O app
token também pode vir do ambiente (**`ADAFLOW_APP_TOKEN`**, alias `ADA_TOKEN`),
permitindo `new AdaflowClient()` sem argumentos em integrações server-to-server:

```ts
// ADAFLOW_BASE_URL=https://api.cliente.com  ADAFLOW_APP_TOKEN=ada_...
const client = new AdaflowClient(); // pronto — private label, sem usuário logado
```

### Host que já autentica (`authFetch`)

Quando o app já tem um `fetch` que injeta o Bearer e renova em 401 (ex.: sessão
por cookie servida no mesmo host do Adaflow), passe-o em `authFetch`. O SDK não
envia credencial própria, então não combine com `jwt` nem `appToken`. Uploads
para URLs pré-assinadas seguem no `fetch` comum, para o Bearer não ir ao storage.

```ts
const client = new AdaflowClient({
  authFetch: auth.fetch, // renova e repete em 401 por conta própria
  baseUrl: '',           // mesma origem (browser); também aceita '/api'
  client: 'ada-one',     // header x-ada-client: atribuição de uso no gateway
});
```

### Timeout, cancelamento e retry

```ts
const client = new AdaflowClient({
  jwt,
  timeoutMs: 30_000,              // até a resposta chegar; sem default
  retry: { retries: 2, baseMs: 300 }, // default; `false` desliga
});

// Por chamada: cancela com o signal (ex.: TanStack Query) e sobrepõe o prazo.
await client.agents.list({ limit: 20 }, { signal, timeoutMs: 5_000 });
```

- O prazo vale até os headers chegarem. Em stream, o corpo segue enquanto durar
  e só o `signal` do chamador o interrompe.
- O retry só vale para **GET**, em erro de rede e 502/503/504 (respeita
  `Retry-After`), e para as chamadas de `client.media` que podem se repetir sem
  gerar de novo. 401 nunca é repetido: quem renova é a credencial.

## SSO handoff (browser)

O Adaflow é o Identity Provider. O app redireciona para o handoff e recebe o
JWT no fragment `#sso_token=` (não vai ao servidor nem vaza por Referer):

Use a sessão gerenciada — ela guarda o token, anexa o `Authorization`, renova
em 401 e traz as proteções anti-loop de redirect (guarda por cooldown, 401
amarrado ao token da request, single-flight):

```ts
import { createSsoSession } from '@adaflow/sdk';

const session = createSsoSession({
  adaflowUrl: 'https://adaflow.adalink.ai',
  // Onde ficam as rotas /v1/auth/* (gateway, ou proxy do seu app). Com ela o
  // JWT de 15 min é renovado sem redirect por até 7 dias.
  authUrl: 'https://zeus.adalink.app',
  onSessionLost: () => mostrarTelaDeLogin(),
});

session.login();         // botão "Entrar" → redireciona ao handoff
session.completeLogin(); // na página de callback: consome #sso_token/#sso_code e limpa a URL

// Renovação em 401 já embutida; com sessão ativa no Adaflow é transparente
const res = await session.fetch('https://zeus.adalink.app/v1/autonomous-agents');
```

### Sessão de 7 dias no backend do app (0.9+)

O guia da plataforma pede que a sessão de 7 dias (`sso-app`) fique só no
backend do app. Com `backendSession: true`, a troca do `#sso_code`, a
renovação e a saída passam pelo backend do app, que guarda a sessão num cookie
`httpOnly` cifrado; no navegador fica só o JWT de 15 minutos:

```ts
// Navegador
const session = createSsoSession({
  adaflowUrl: 'https://adaflow.adalink.ai',
  authUrl: '/api/adaflow-auth', // backend do próprio app
  backendSession: true,
  onSessionLost: () => mostrarTelaDeLogin(),
});

// Servidor (Next.js: app/api/adaflow-auth/[...path]/route.ts)
import { createSsoSessionProxy } from '@adaflow/sdk';

const proxy = createSsoSessionProxy({
  gatewayUrl: process.env.ADAFLOW_GATEWAY_URL!,
  secret: process.env.ADAFLOW_SESSION_SECRET!, // 32+ caracteres, só no servidor
  secure: process.env.NODE_ENV === 'production',
});
export const GET = (req: Request) => proxy.handleOrNotFound(req);
export const POST = GET;
```

O proxy atende `POST …/v1/auth/partner/handoff/exchange`,
`GET …/v1/auth/token` e `POST …/v1/auth/sign-out`, repassa a `Origin` do
navegador na troca do código e apaga o cookie quando o gateway recusa a
sessão. Sem `backendSession`, o comportamento é o da 0.8 (sessão no
`sessionStorage`).

### Nenhum token no navegador (recomendado para apps novos, 0.10+)

Com `serverLogin`, o JWT de 15 minutos também fica no servidor. O navegador só
tem o cookie `httpOnly` do app:

```ts
// Servidor: lib/adaflow-session.ts
import { createSsoSessionProxy, SsoSessionUnavailableError } from '@adaflow/sdk';

export const sessionProxy = createSsoSessionProxy({
  gatewayUrl: process.env.ADAFLOW_GATEWAY_URL!,
  secret: process.env.ADAFLOW_SESSION_SECRET!,
  cookieName: '__Host-adaflow_session', // o prefixo exige HTTPS
  serverLogin: { adaflowUrl: process.env.ADAFLOW_URL!, appUrl: process.env.APP_URL! },
});

// Servidor: app/api/adaflow-auth/[...path]/route.ts
export const GET = (req: Request) => sessionProxy.handleOrNotFound(req);
export const POST = GET;

// Servidor: qualquer rota do app
const jwt = await sessionProxy.getJwt(request); // null = responda 401
const client = new AdaflowClient({ jwt });

// Navegador: o botão é um link, e a página de callback troca o código
<a href="/api/adaflow-auth/login?returnTo=/painel">Entrar com o Adaflow</a>
const result = await completeServerLogin({ authUrl: '/api/adaflow-auth' });
if (result.ok) location.replace(result.returnTo);
```

- `getJwt` renova o JWT quando falta pouco para vencer e junta as renovações
  simultâneas. Ele lança `SsoSessionUnavailableError` quando o gateway não
  responde: devolva `503`, nunca `401`, para não derrubar quem está logado.
- O login só vale no navegador em que começou, e `returnTo` só aceita caminho
  interno.
- **Confira o header `Origin` nas rotas que escrevem.** O cookie autentica
  sozinho, e `SameSite=Lax` não separa apps irmãos em `*.adalink.app`.

As pontas do fluxo continuam disponíveis soltas (`buildHandoffUrl`,
`consumeSsoToken`) — mas o tratamento manual de 401 é fácil de errar (loop
infinito de redirect); prefira `createSsoSession`.

## Conversa com especialista

> **Modelo direto mudou de SDK.** Para classificar, extrair, resumir ou gerar texto
> com um modelo do catálogo, use o `@adaflow/router-sdk`. Aqui a chamada ainda
> funciona, mas está obsoleta. Troca passo a passo no [guia de migração](../../docs/MIGRACAO-ROUTER.md).

```ts
// Especialista: assistant:<uuid> — prompt, skills, conectores, tools MCP e
// governança valem, e a base de conhecimento também, com o RAG do especialista ligado
const result = await client.chat.create({
  model: 'assistant:0198c9a1-...',
  messages: [{ role: 'user', content: 'Resuma o contrato X.' }],
});

// Histórico server-side: persista o chatId e envie só a mensagem nova
const followUp = await client.chat.create({
  model: 'assistant:0198c9a1-...',
  chatId: result.chatId,
  messages: [{ role: 'user', content: 'E os riscos?' }],
});

// Streaming — includeUsage pede o chunk final (choices: []) com o usage do turno
const stream = await client.chat.stream({
  model: 'assistant:0198c9a1-...',
  messages,
  includeUsage: true,
});
for await (const chunk of stream) {
  process.stdout.write(chunk.choices[0]?.delta.content ?? '');
  if (chunk.usage) console.log(chunk.usage.total_tokens);
}
```

### Objeto no formato do seu schema

`createObject` pede `json_schema`, que a plataforma valida, e devolve o objeto já
lido. Resposta cortada por `maxTokens`, filtrada ou ilegível vira
`ChatObjectError` (`truncated`, `content_filter`, `invalid_json`), nunca dado
parcial. O PDF e a imagem vão na última mensagem `user`:

```ts
import { pdfPart } from '@adaflow/sdk';

const { data } = await client.chat.createObject<{ vencimento: string | null }>({
  model: 'assistant:0198c9a1-...',
  name: 'documento',
  schema: {
    type: 'object',
    properties: { vencimento: { type: ['string', 'null'] } },
    required: ['vencimento'],
    additionalProperties: false,
  },
  messages: [
    {
      role: 'user',
      content: [{ type: 'text', text: 'Quando este documento vence?' }, pdfPart(bytes, 'alvara.pdf')],
    },
  ],
});
```

O tipo `T` é uma promessa sua: valide o conteúdo (datas, valores) antes de gravar.

### Ferramentas executadas pelo app (obsoleto)

> Use `tools` no `@adaflow/router-sdk`. Para um especialista, exponha a ferramenta
> como servidor MCP.

Só com modelo do catálogo e sem `chatId`. `result.toolCalls` traz as chamadas; o
app executa, acrescenta a mensagem do modelo e uma `role: 'tool'` por chamada, e
manda o histórico de novo:

```ts
const first = await client.chat.create({ model, messages, tools });
if (first.toolCalls.length > 0) {
  messages.push({ role: 'assistant', content: first.content || null, tool_calls: first.toolCalls });
  for (const call of first.toolCalls) {
    messages.push({ role: 'tool', tool_call_id: call.id, content: await run(call) });
  }
  const answer = await client.chat.create({ model, messages, tools });
}
```

Limitações da rota (detalhes em [OPENAI-COMPAT.md](../../docs/OPENAI-COMPAT.md#limitações-conhecidas)):

- **Saída estruturada** — `response_format` (`json_schema`) é aplicado e
  validado; fora do formato, `structured_output_invalid`.
- **Imagem e PDF** só na última mensagem `user`: até 5 de cada, 5 MB por imagem,
  10 MB por PDF, 12 MB no total. Imagem por URL `https://` e PDF já valem na
  homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)
  (até lá, `400`).
- **`tools` do app** com modelo do catálogo e sem `chatId`; com `assistant:<uuid>`,
  exponha a ferramenta como servidor MCP (seção 3.4 do guia). Mesma
  disponibilidade do PDF (até lá, `400 unsupported_parameter`).
- **`finish_reason: 'length'`** = resposta truncada por `maxTokens`.
- **`usage`** vem real ou omitido, nunca zerado.

## Agentes autônomos

```ts
const { data } = await client.agents.list({ search: 'relatório' });

// Síncrono
const exec = await client.agents.execute(agentId, {
  input: 'Gere o relatório semanal',
  threadId: 'meu-app:user-42', // reenvie para manter contexto
});

// Streaming SSE
for await (const event of client.agents.stream(agentId, { input: '...' })) {
  console.log(event);
}
```

## Repositórios de conhecimento

```ts
const repo = await client.repositories.create({ name: 'Contratos 2026' });

// Upload orquestrado: presign → PUT no storage → confirm (os 3 passos em um)
const { fileId } = await client.repositories.uploadDocument(repo.id, {
  fileName: 'contrato.pdf',
  contentType: 'application/pdf',
  data: await readFile('./contrato.pdf'),
});

// Vincula ao especialista: os arquivos passam a compor o RAG dele
await client.specialists.linkRepository(specialistId, repo.id);

// Achar um repositório pelo nome, ver os arquivos e tirar as versões antigas
const { items: [contratos] } = await client.repositories.list({ search: 'Contratos' });
if (contratos) {
  const arquivos = await client.repositories.listFiles(contratos.id);
  // a lista não tem ordem garantida: a mais recente é a de createdAt maior
  const antigas = [...arquivos].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(1);
  for (const a of antigas) await client.repositories.removeFile(contratos.id, a.projectFileId);
}

// Desfazer o vínculo com o especialista
await client.specialists.unlinkRepository(specialistId, repo.id);
```

> O RAG vale no chat do Adaflow e nas chamadas `assistant:<uuid>` via
> `/v1/openai`, quando o especialista está com RAG ligado. Nessas chamadas o
> Adaflow usa a **última mensagem do usuário** como consulta do RAG: mande o
> contexto do app numa mensagem `system` e deixe a pergunta limpa.

O processamento (OCR/embedding) é assíncrono após o `confirm`; acompanhe via
`client.repositories.listFiles(repo.id)` (`extractionStatus` e `indexingStatus`).
Cada envio gera um `projectFileId` novo; a plataforma não substitui arquivo no lugar.

## Documentos

Upload, consulta e processamento de documentos de um **Espaço** (`spaceId`). O
espaço é o contêiner onde o trabalho acontece; a plataforma ainda o chama de
projeto, e o SDK traduz o nome nos dois sentidos.

```ts
// Upload completo: presign → PUT direto no storage → confirm.
const doc = await client.documents.upload({
  spaceId,
  fileName: 'contrato.pdf',
  contentType: 'application/pdf',
  data: arquivo, // Blob, ArrayBuffer ou Uint8Array; até 500 MB
});

// Extração e indexação são assíncronas e não têm stream: o helper consulta.
const pronto = await client.documents.waitUntilProcessed(doc.id);
if (pronto.extractionStatus === 'FAILED') console.warn(pronto.errorCode, pronto.errorMessage);

const docs = await client.documents.list({ spaceId, status: 'COMPLETED', limit: 50 });
const thumb = await client.documents.thumbnail(doc.id); // null enquanto não há frame
const media = await client.documents.mediaContent(doc.id); // transcrição e frames (áudio e vídeo)
await client.documents.delete(doc.id); // definitivo
```

- O PUT envia o `Content-Type` que a plataforma assinou (não o informado);
  divergir dá 403 no storage. O `upload` já cuida disso, e o PUT usa o `fetch`
  comum, sem o Bearer.
- `skipIndexing: true` guarda o arquivo só como anexo.
- Também: `presign`/`confirm` separados, `importFromProvider` (Drive, OneDrive),
  `reprocess`, `reindex` e `pages` (imagens das páginas).
- Para a IA ler um documento que já está na plataforma, mande `documentPart(doc.id)`
  no chat. Para conferir a citação dela, `documents.text(id, { from: 3, limit: 1 })`
  traz a página 3, e `documents.allText(id)`, o texto inteiro.
- Permissões: leitura `knowledge.documents.read.*`, upload
  `knowledge.documents.upload` (flag `knowledge.creation`), exclusão
  `knowledge.documents.delete.*`. Upload num espaço pede papel EDITOR ou acima.

## O próprio app na plataforma

Só no servidor do app. `current` e `syncSpecialist` usam a sessão `sso-app` da
pessoa; `notify`, um app token com o escopo `notifications:send`.

```ts
const { enabled, canAdminister } = await client.app.current();

// Instruções versionadas no repositório; sem mudança, nada é gravado.
await client.app.syncSpecialist('redator', {
  name: 'Redator',
  description: 'Escreve propostas',
  instructions,
  tools: [], // só o que o app usa: cada ferramenta é cobrada em toda chamada
});

const { recipients } = await servidor.app.notify({
  recipients: [userId],
  subject: 'Contrato vence em 7 dias',
  text: 'O contrato de aluguel vence em 29/12.',
  idempotencyKey: `vencimento:${itemId}:7`, // do fato avisado, nunca aleatória
});
```

Regras, limites e erros na seção 6 do
[guia](../../docs/INTEGRATED-APPS-GUIDE.md#6-recursos-novos-da-plataforma-para-apps).

## Imagem e vídeo

> Depende da plataforma: as rotas e o escopo `media:own-app` ainda não estão em
> homologação nem em produção, e a flag `creative-studio.integrated-apps` nasce
> desligada em cada organização.

Só no servidor do app, com o `jwt` da pessoa (sessão `sso-app`). App token é
recusado (`user_session_required`), e no navegador nada funciona (`server_only`).

```ts
const client = new AdaflowClient({ jwt });

const { uploadId } = await client.media.uploadReference({
  fileName: 'vista.png',
  contentType: 'image/png',
  data: bytes, // PNG, JPEG ou WebP, até 10 MB
});

const { id } = await client.media.createImage({
  idempotencyKey: pedido.chave, // gravada com o pedido, antes de chamar
  prompt: 'Fachada de concreto aparente ao entardecer',
  referenceImages: [{ uploadId }],
  referenceMode: 'preserve',
  externalId: 'obra-123/vista-frontal',
});

const pronta = await client.media.waitFor(id, { signal });
if (pronta.status === 'completed') {
  const { data, contentType } = await client.media.download(id); // guarde no app: a URL vale 1 h
} else {
  mostrar(pronta.error?.message);
}
```

- **O resultado é ilustração.** Mostre-o rotulado como feito por IA e peça
  conferência humana. Nunca o use como medição nem como prova, nem com
  `referenceMode: 'preserve'`.
- **`idempotencyKey` é obrigatória** e o SDK nunca cria uma. Ao tentar o mesmo
  pedido de novo, repita a chave: é o que impede gerar e cobrar duas vezes.
  Depois de `failed`, geração nova pede chave nova.
- O SDK repete sozinho em 429, 503 e falha de rede, com a mesma chave. Ao criar,
  também no `409 IDEMPOTENCY_KEY_IN_PROGRESS` (pedido igual ainda em preparo); os
  outros 409 nunca se repetem. Se o
  `Retry-After` passar de 5 s, o erro volta com `retryAfterMs`.
- `waitFor` devolve qualquer situação final sem lançar. Desistir da espera não
  cancela: use `cancel`. Em função serverless, grave o `id` e consulte com `get`.
- `charged` pode vir `false` logo depois de `completed` e virar `true` mais tarde.
  Use o arquivo sem esperar por ele, e não mostre `false` como "grátis".
- Com a flag desligada, `get`, `waitFor`, `download` e `cancel` seguem valendo para
  o que já começou. Criar, listar, enviar referência e `capabilities` dão `403`.
- `403` sem código ao criar: falta a permissão do Estúdio Criativo da pessoa na
  Adaflow, ou a flag está desligada. Veja no guia
  [como distinguir](../../docs/INTEGRATED-APPS-GUIDE.md#66-imagem-e-vídeo).
- `err.isScopeError`: a pessoa entrou antes de o escopo existir e precisa sair e
  entrar de novo no app. Renovar o JWT não resolve.
- Recusa da plataforma é `AdaflowApiError`; falha vista pelo SDK (prazo, tipo,
  tamanho, resposta fora do contrato) é `AdaflowMediaError`.
- Também: `createVideo` (até 8 s, com quadro inicial e final), `capabilities`,
  `list` (por cursor) e `presignUpload`/`confirmUpload` separados.

Campos, limites e erros na seção 6.6 do
[guia](../../docs/INTEGRATED-APPS-GUIDE.md#66-imagem-e-vídeo).

## Voz para texto

> Depende da plataforma: o escopo `voice:dictation` ainda não está em homologação
> nem em produção. Até lá a chamada responde `403 SCOPE_REQUIRED`.

```ts
const { transcript } = await client.voice.transcribe({
  data: audio, // Blob, ArrayBuffer ou Uint8Array; até 1.000.000 bytes
  contentType: 'audio/webm',
  durationSeconds: 12.5, // opcional
});
```

- Precisa do `jwt` da pessoa (sessão `sso-app`) e da permissão `chat.voice.use`,
  que o papel member não tem por padrão.
- Cada transcrição é cobrada pela duração, inclusive áudio sem fala. O SDK não
  repete sozinho: deixe a pessoa tentar de novo.
- O áudio sai para o provedor de transcrição da plataforma. Avise a pessoa antes
  de gravar e mostre o texto para conferência antes de guardá-lo como registro.

## Governança / Trilha de Auditoria

Registre os passos do usuário logado — eles aparecem no módulo Governança do
Adaflow identificados como `App: <nome>`:

```ts
// Browser: tracker buffered (fail-soft, flush automático + keepalive no unload)
const tracker = client.governance.tracker({ app: 'meu-app' });
tracker.track({
  action: 'app.contrato.aprovado',   // namespace obrigatório: app.<dominio>.<verbo>
  resource: 'Contrato',
  actionLabel: 'Contrato aprovado',  // label pt-BR exibido na Governança
});

// Server-side / evento crítico: imediato e awaitável (idempotente por eventId)
await client.governance.track(
  { action: 'app.proposta.enviada', resource: 'Proposta', eventId: proposta.id },
  { app: 'meu-app' },
);

// Sessão automática (browser): heartbeat 60s + session-end no fechamento
import { startSessionTracking } from '@adaflow/sdk';
const handle = startSessionTracking(client);
handle.pageView('/contratos');   // no route-change do SPA
await handle.stop();             // no logout/cleanup

// Leitura (exige permissão platform.audit.read — 403 → err.isPermissionError)
const page = await client.governance.listLogs({ sourceService: 'app:meu-app' });
```

Nunca coloque PII/segredos em `metadata` (cap 4KB). No browser, aponte o
`baseUrl` para um proxy do seu app, com allowlist só das rotas de auditoria: sem CORS.

### Lado servidor: verificar o SSO e registrar o acesso

O admin do Adaflow precisa saber **quem acessou o app** e **que trilha a pessoa
fez**. O SSO já registra o login do lado do Adaflow; o app registra o acesso a
ele mesmo e os momentos de negócio, sempre assinados com o JWT da pessoa (a
plataforma tira o autor da credencial, nunca do payload).

```ts
import { createJwtVerifier, recordAppAccess, AdaflowTokenError } from '@adaflow/sdk';

// Um por processo: guarda o JWKS em cache e só busca de novo em rotação de chave.
const verifier = createJwtVerifier({
  authorizedParty: process.env.APP_URL, // recusa token emitido para outro app (azp)
  jwksUrl: process.env.ADAFLOW_JWKS_URL!, // https://adaflow.adalink.ai/v1/auth/jwks (URL completa, usada como está)
  issuer: process.env.ADAFLOW_JWT_ISSUER, // opcional
});

// No callback do SSO (servidor), com o token recebido do handoff:
try {
  const identity = await verifier.verify(token); // EdDSA fixo; exp/nbf/iss/aud
  const user = await findLocalUser(identity.email);
  await recordAppAccess(
    { token, identity, app: 'meu-app', outcome: user ? 'granted' : 'denied', reason: user ? undefined : 'sem_cadastro' },
    { baseUrl: process.env.ADAFLOW_GATEWAY_URL },
  ); // nunca lança: falha na trilha não impede o login
} catch (err) {
  if (err instanceof AdaflowTokenError) return deny(err.code); // expired, invalid_signature...
  throw err;
}
```

A identidade prova quem é a pessoa; a permissão continua local no app. O acesso
entra na Governança como `app.acesso.login` (ou `app.acesso.negado`), categoria
`acesso`, idempotente por sessão do Adaflow: reenviar o mesmo callback não
duplica o registro.

### Catálogo de eventos

Declare os momentos de negócio num lugar só. A validação roda na definição (um
evento fora do contrato quebra no boot, não como 400 em produção), e o
`eventId` é um UUID v5 determinístico: cron que repete ou webhook duplicado
viram `duplicated`, não uma segunda linha.

```ts
import { defineAuditEvents } from '@adaflow/sdk';

export const events = defineAuditEvents('meu-app', {
  quoteApproved: { action: 'app.cotacao.aprovada', label: 'Cotação aprovada', resource: 'Cotacao' },
  quoteDeleted: { action: 'app.cotacao.removida', label: 'Cotação removida', resource: 'Cotacao', severity: 'warning' },
});

await client.governance.track(
  await events.build('quoteApproved', { subjectId: quote.id }),
  { app: 'meu-app' },
);
// Repetição legítima do mesmo momento: passe `occurrence` para não deduplicar.
await events.build('quoteDeleted', { subjectId: quote.id, occurrence: String(version) });
```

### Webhook da organização (0.10+)

`verifyWebhook` confere a assinatura do corpo cru e devolve o evento tipado de
saída de pessoa ou de troca de papel. Erro é `AdaflowWebhookError`, com `status`
pronto para a resposta. Guarde `event.id` com índice único: a entrega pode se
repetir e chegar fora de ordem.

```ts
const event = await verifyWebhook({
  rawBody: await request.text(),
  signature: request.headers.get('x-adalink-signature'),
  secret: process.env.ADAFLOW_WEBHOOK_SECRET!,
});
if (event.type === 'organization.member.removed') await encerrarSessao(event.data.userId);
```

## App protegido pelo login da Adaflow (`createResourceServer`)

Para o app que recebe chamadas de fora (um servidor MCP usado pelo claude.ai, pelo
ChatGPT ou pelo Claude Code) e quer que a **Adaflow decida quem entra**. O app é
cadastrado na Adaflow com a URL do recurso e os escopos; a pessoa faz o login da
conta dela e o cliente passa a mandar um token de acesso emitido só para esse app.

```ts
import { createResourceServer } from '@adaflow/sdk';

// Um por processo: guarda o JWKS em cache.
export const resource = createResourceServer({
  app: 'po-mcp',
  resource: 'https://po.adalink.app/api/mcp', // idêntica à URL cadastrada no app na Adaflow
  scopes: ['po.read', 'po.write'],            // os mesmos nomes do cadastro
});
```

Sirva os metadados no caminho que `resource.metadataPath` informa. No Next.js, em
`app/.well-known/oauth-protected-resource/api/mcp/route.ts`:

```ts
export const GET = () => resource.metadataResponse();
```

E confira cada requisição da rota protegida:

```ts
export async function POST(request: Request) {
  const auth = await resource.verify(request, { scopes: ['po.read'] });
  if (!auth.ok) {
    logger.warn({ reason: auth.reason }, 'acesso recusado'); // motivo técnico só no log
    return auth.response; // 401 ou 403 já no formato que os clientes MCP entendem
  }
  const { sub, organizationId, scopes, clientId } = auth.identity;
  // ...
}
```

O que `verify` confere, sem rede além do JWKS em cache: assinatura EdDSA, emissor,
validade, audiência igual à URL do recurso e os escopos pedidos.

| Situação | Resposta |
|---|---|
| Sem `Authorization: Bearer` | 401 com `WWW-Authenticate: Bearer resource_metadata="..."`, que leva o cliente a iniciar o login |
| Token expirado, de outro app, de outro emissor ou adulterado | 401 com `error="invalid_token"` |
| Token válido sem o escopo da rota | 403 com `error="insufficient_scope"` |
| JWKS da Adaflow fora do ar | 503: ninguém entra sem conferência |

Pontos que valem saber antes de usar:

- **Quem entra é decidido na Adaflow**, na emissão do token (permissão de uso do
  app, por pessoa, time ou papel). O app não repete essa regra; o que ele faz com
  cada escopo continua sendo dele.
- **O token vale 15 minutos e é conferido sem consultar a plataforma.** Quem perde
  o acesso continua entrando até o token vencer. Ação que não tolera essa janela
  precisa de conferência própria no app.
- **`identity` traz `sub`, `organizationId`, `scopes` e `clientId`.** O token de
  acesso não carrega e-mail, nome nem papel hoje: os três campos existem no tipo,
  mas chegam `undefined`.
- **O token do app não vale na API da Adaflow** (a audiência é o app). Para chamar
  a plataforma, o app usa a própria credencial no `AdaflowClient`.
- **Outro ambiente:** `issuer` e `jwksUrl` nas opções, ou as envs `ADAFLOW_ISSUER`
  (ex.: `https://adaflow-homolog.adalink.app/v1/auth`) e `ADAFLOW_JWKS_URL`. O
  padrão é produção (`https://adaflow.adalink.ai/v1/auth`).
- O SDK não guarda token nem segredo, e só lê o token do header `Authorization`.

## Tratamento de erros

Toda resposta não-2xx vira `AdaflowApiError`, normalizando os dois envelopes
de erro da plataforma (OpenAI e gateway):

```ts
import { AdaflowApiError } from '@adaflow/sdk';

try {
  await client.chat.create(params);
} catch (err) {
  if (err instanceof AdaflowApiError) {
    if (err.isAuthError) refazerHandoff();          // 401 — JWT expirado
    else if (err.isInsufficientQuota) avisarSaldo(); // condição do tenant, não é bug
    else if (err.isRateLimit) retryComBackoff();     // 429
    else reportar(err.status, err.code, err.message);
  }
}
```

## Desenvolvimento

```bash
pnpm typecheck   # tsc --noEmit
pnpm test        # vitest
pnpm build       # tsup — ESM + CJS + d.ts
```
