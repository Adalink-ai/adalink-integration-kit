# Catálogo de padrões Adalink

Fonte única dos padrões que todo app da Adalink segue para ser mantido pela equipe de sustentação. A skill
`adaflow-auditoria-padrao` confere um repositório contra este catálogo; o README do repositório o resume.

**Como ler cada item**

- **Nível**:
  - **O** = obrigatório em todo app. Fora dele, é não conformidade.
  - **R** = recomendado. Fora dele, é melhoria.
  - **D** = depende de decisão ainda aberta. Hoje não há nenhum item D; as decisões de 18/12/2026 estão no fim.
- **Recurso em homologação**: item ou trecho marcado "(na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800))" depende de um recurso da plataforma
  que ainda não está em produção. O PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800) já está na homolog. Enquanto a marca
  estiver no catálogo, a auditoria avalia o item normalmente, mas a falta dele vira requisito **P3** com a nota
  "recurso da plataforma em homologação", e o "Como corrigir" diz que só vale depois da promoção para produção. Quando o recurso
  chegar a produção, a marca sai deste catálogo e passa a valer o nível do item.
- **Verificar**: como a auditoria confere o item (arquivo, comando ou busca).
- **Corrigir**: o caminho para entrar no padrão.
- **Referência**: onde o padrão já está implementado.
  - Caminhos começando por `kit/` estão neste integration-kit.
  - Os demais apontam para repositórios internos da Adalink (Escudo, ObraCheck, Rabisco, Equilibra, plataforma);
    peça acesso a quem cuida da sustentação.
  - "régua" é o par Escudo e ObraCheck, cuja constituição é o `AGENTS.md` de cada um.

O stack de referência é TypeScript, pnpm, Node 22, Fastify ou Next.js e Postgres. App em outro stack segue a mesma
regra com a ferramenta equivalente: a regra vale, a ferramenta é exemplo.

---

## INT: integração com a plataforma Adalink (Adaflow)

Fonte primária: o guia da plataforma `adalink-platform/docs/INTEGRATED-APPS-GUIDE.md` e
`Adalink-Agents-Pipeline/docs/SSO-HANDOFF-EXTERNAL-APPS.md`. Quando o guia do integration-kit divergir, vale o da
plataforma, que é o mais novo.

### INT-01 · Entrada pelo SSO do Adaflow · O
- **Regra:** a pessoa entra pelo repasse (handoff) do Adaflow.
  - O app redireciona para `https://<adaflow>/sso/handoff?redirect-url=<url>`.
  - O Adaflow volta com `#sso_token=<jwt>&sso_code=<código>` no fragmento.
  - Não existe autenticação paralela incompatível. Um login local, se houver, é complemento decidido e documentado
    num ADR.
- **Verificar:** busca por `sso/handoff` e `sso_token` no código. Se houver um provedor de login próprio, deve existir
  um ADR que o justifique.
- **Corrigir:** implementar o fluxo do guia da plataforma (seção de SSO) ou usar `createSsoSession` do
  `@adaflow/sdk`, observando o INT-04.
- **Referência:**
  - `Rabisco/apps/rabisco-api` (`platform-protocol.ts`)
  - `equilibra/src/server/adaflow/index.ts`
  - `obracheck/apps/api/src/modules/identity/*adaflow*`

### INT-02 · JWT validado no servidor pela JWKS · O
- **Regra:**
  - O JWT do repasse é validado no servidor: assinatura EdDSA pela JWKS do Adaflow (`/v1/auth/jwks`), `iss`
    conferido e expiração respeitada (15 min).
  - O fragmento nunca é aceito sem verificação.
  - Todo JWT da plataforma sai com `aud` igual ao `iss` (a URL do Adaflow), então o `aud` não diz para qual app o
    token foi emitido. Não troque a checagem de `aud`: quem diz o app é a claim `azp` (INT-14).
- **Verificar:** existe um verificador (`createJwtVerifier`, `jose` `jwtVerify` com JWKS remoto, ou equivalente)
  com issuer configurado. Não há leitura de claims sem verificação.
- **Corrigir:** `createJwtVerifier` do `@adaflow/sdk` ou `jose` com `createRemoteJWKSet`, mais issuer vindo do
  ambiente.
- **Referência:**
  - `adalink-integration-kit/packages/sdk/src/jwt-verifier.ts`
  - `obracheck/apps/api/src/modules/identity/infrastructure/adaflow-jwt-verifier.ts`

### INT-03 · Troca do `sso_code` no servidor · O
- **Regra:**
  - O `sso_code` (uso único, 3 min, amarrado à origem) é trocado no servidor em
    `POST /v1/auth/partner/handoff/exchange`, sem cookie, e devolve a sessão `sso-app` de 7 dias.
  - A troca sai do backend do app por causa do INT-04 (sessão só no backend), não só por CORS. Hoje o CORS do
    gateway libera `*.adalink.ai`, e app em `*.adalink.app` não alcança essas rotas pelo navegador. (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)):
    o gateway passa a liberar `https://<app>.adalink.app`, sem credenciais, só em
    `POST /v1/auth/partner/handoff/exchange`, `GET /v1/auth/token` e `POST /v1/auth/sign-out`. Isso não autoriza
    trocar o código nem guardar a sessão de 7 dias no navegador.
- **Verificar:** chamada a `handoff/exchange` a partir do servidor, não do navegador.
- **Corrigir:** endpoint de callback no backend que recebe o código e faz a troca.
- **Referência:**
  - `obracheck/.../adaflow-exchange-client.ts`
  - `Rabisco/.../platform-protocol.ts`
  - `equilibra/src/server/adaflow/index.ts`

### INT-04 · Sessão e tokens só no backend · O
- **Regra:**
  - A sessão `sso-app` (7 dias) e qualquer token do Adaflow ficam só no servidor, cifrados.
  - Nunca em `localStorage`, `sessionStorage`, cookie legível por JavaScript ou variável `NEXT_PUBLIC_*`.
  - O navegador recebe só um cookie de sessão próprio, `httpOnly`.
  - Renovação por `GET /v1/auth/token` (Bearer), feita pelo backend.
- **Verificar:** busca por `sessionStorage`, `localStorage` e `NEXT_PUBLIC_` perto de token e sessão. O cookie de
  sessão tem `httpOnly`.
- **Corrigir:** `@adaflow/sdk` 0.9 ou mais novo, com `createSsoSession({ authUrl: '<rota do backend do app>',
  backendSession: true })` no navegador e `createSsoSessionProxy` no backend. A sessão de 7 dias vai para um cookie
  `httpOnly` cifrado (`ADAFLOW_SESSION_SECRET`); no navegador fica só o JWT de 15 minutos.
- **Referência:**
  - `kit/packages/sdk/src/sso-session-proxy.ts` e `kit/skills/adaflow-sso/SKILL.md`
  - `Adalink-Agents-Pipeline/docs/SSO-HANDOFF-EXTERNAL-APPS.md` (obrigações do app)

### INT-05 · Higiene do repasse · O
- **Regra:**
  - Limpar o fragmento com `history.replaceState` logo após ler.
  - Estado anti-CSRF em cookie `httpOnly` de vida curta (cerca de 10 min).
  - Não usar `/sso/finish`.
- **Verificar:** existe `replaceState` no tratamento do retorno e um cookie de estado curto.
- **Corrigir:** seguir a seção de SSO do guia da plataforma.
- **Referência:**
  - `obracheck/.../identity-adaflow-cookie.ts`
  - `equilibra` (cookie `eq_af_state`)

### INT-06 · Hosts e redirecionamento · O
- **Regra:**
  - O app publicado fica em `*.adalink.app` ou `*.adalink.ai`, com HTTPS.
  - O retorno do repasse aceita só hosts da lista (`ADAFLOW_SSO_REDIRECT_HOSTS`); `localhost` só em desenvolvimento.
- **Verificar:** existe uma lista de hosts de retorno validada no servidor.
- **Corrigir:** validar o `redirect-url` contra a lista antes de iniciar o repasse.
- **Referência:** `Adalink-Agents-Pipeline/apps/web/src/features/auth/lib/is-allowed-sso-redirect.ts`

### INT-07 · Identidade não concede permissão · O
- **Regra:**
  - O token prova quem é a pessoa, nunca o que ela pode fazer no app.
  - O papel do Adaflow (`role`, `isPlatformAdmin`) não vira permissão no app.
  - A autorização é local, por concessões ou papéis do próprio app.
- **Verificar:** busca por `role` e `isAdmin` derivados de claims do JWT em guards e políticas.
- **Corrigir:**
  - Criar o vínculo local (pessoa ↔ organização ↔ papel do app) no primeiro acesso, com papel padrão mínimo.
  - Daí em diante, decidir só pelo vínculo local.
- **Referência:**
  - `adalink-integration-kit/packages/sdk/src/jwt-verifier.ts` (comentário do contrato)
  - `obracheck/.../ensure-sso-member.ts`
  - `equilibra/src/server/routers/adaflow-router.ts` (`ssoDefaultRole`)

### INT-08 · Organização vinda do token · O
- **Regra:**
  - O tenant do app sai do `organizationId` do token verificado, nunca do corpo ou da query do pedido.
  - Organização sem tenant provisionado é recusada com erro explícito.
  - Membro removido no app não volta só por entrar pelo SSO.
  - Pessoa que sai da organização no Adaflow perde o acesso no app sem esperar o próximo login (webhook, INT-15).
- **Verificar:** onde o tenant é resolvido. Não pode haver `organizationId` lido do body.
- **Corrigir:** resolver o tenant no callback do SSO e guardá-lo na sessão do servidor.
- **Referência:** `obracheck/.../adaflow-complete-handoff.ts` (`organization_not_provisioned`)

### INT-09 · Escopos da sessão `sso-app` · O
- **Regra:**
  - O app só chama rotas cobertas pelos escopos da credencial que usa.
  - A lista vigente está na tabela de escopos do guia da plataforma (`adalink-platform/docs/INTEGRATED-APPS-GUIDE.md`,
    seção de escopos). Sessão `sso-app` e token de app têm listas diferentes: confira a da credencial certa.
  - Fora do escopo o gateway responde `403 SCOPE_REQUIRED`.
  - Escopo novo entra por PR na plataforma, não por contorno no app.
- **Verificar:** as chamadas ao gateway do Adaflow e a rota de cada uma.
- **Corrigir:** remover a chamada fora do escopo, ou pedir o escopo à plataforma.

### INT-10 · Credencial do app no servidor · O
- **Regra:**
  - `ADAFLOW_APP_TOKEN` e qualquer credencial de app ficam só no servidor.
  - Para agir em nome da pessoa, prefira o JWT da pessoa ao token do app.
- **Verificar:** a credencial não aparece em código de cliente, em `NEXT_PUBLIC_*` nem em bundle.
- **Corrigir:** mover a chamada para o backend.

### INT-11 · Auditoria, governança e compliance enviadas ao Adaflow · O (decidido em 18/12/2026)
- **Regra:** tudo o que é auditoria, governança, compliance e DLP vai para o Adaflow, que é o painel único da
  organização. O app não mantém um painel paralelo.
  - Ações relevantes viram eventos de auditoria na plataforma (escopo `audit.ingest`: `POST /v1/audit/events` e
    `/batch`), com `"app": "<slug>"` e ação `app.<domínio>.<verbo>`.
  - O acesso ao app é registrado (`recordAppAccess`) e a sessão é rastreada (`startSessionTracking`, tracker de
    governança do `@adaflow/sdk`).
  - Os slugs `claude-code`, `elos` e `sso-app` são reservados.
- **Entrega garantida:** a trilha local (ARQ-05) continua existindo, gravada na mesma transação da mudança. O envio
  ao Adaflow sai dela pela outbox (ARQ-06), com tentativas e dead-letter, para nenhum evento se perder se a
  plataforma estiver fora.
- **Só metadados:** o evento não leva conteúdo, arquivo, foto, prompt nem dado pessoal além do id da pessoa.
- **Verificar:** existe um emissor de auditoria e governança para o Adaflow, ligado à outbox.
- **Corrigir:**
  - Job da outbox que envia os eventos pelo cliente do `@adaflow/sdk`, mais `recordAppAccess` no login.
  - Se a tela também enviar evento, proxy com allowlist estrita só das rotas de auditoria.
- **Referência:** `adalink-integration-kit/packages/sdk/README.md` (governança),
  `adalink-integration-kit/templates/nextjs/src/worker/deliver-audit-event.ts` e `src/kernel/outbox.ts`

### INT-12 · Uso do integration-kit · O (decidido em 18/12/2026)
- **Regra:** todo app usa o `@adaflow/sdk` 0.10 ou mais novo, com versão fixada, para sessão SSO, verificação de JWT,
  auditoria, governança e cliente da plataforma. Implementação própria não é aceita.
- **Verificar:** dependência `@adaflow/sdk` e versão.
- **Referência:** `adalink-integration-kit/README.md`

### INT-13 · Nomes das variáveis de integração · O (decidido em 18/12/2026)
- **Regra:** todas com prefixo `ADAFLOW_` (as do Router, com `ADALINK_ROUTER_`) e só no servidor:

  | Variável | Uso | Segredo |
  |---|---|---|
  | `ADAFLOW_URL` | front do Adaflow (início do repasse SSO) | não |
  | `ADAFLOW_GATEWAY_URL` | API Gateway (`/v1/auth/*`, `/v1/openai`, especialistas, auditoria) | não |
  | `ADAFLOW_JWKS_URL` | JWKS (padrão: `${ADAFLOW_GATEWAY_URL}/v1/auth/jwks`) | não |
  | `ADAFLOW_JWT_ISSUER` | `iss` esperado no JWT | não |
  | `ADAFLOW_APP_SLUG` | slug do app na auditoria e na governança | não |
  | `ADAFLOW_APP_TOKEN` | credencial do app (server-to-server) | sim |
  | `ADAFLOW_SSO_REDIRECT_HOSTS` | hosts aceitos no retorno do repasse, por vírgula | não |
  | `ADAFLOW_SESSION_SECRET` | sela o cookie da sessão de 7 dias (32+ caracteres) | sim |
  | `ADAFLOW_SPECIALIST_ID` | especialista padrão, quando o app usa um | não |
  | `ADALINK_ROUTER_API_KEY` | chave do Router, quando o app chama modelo direto (nome que o SDK lê) | sim |
  | `ADALINK_ROUTER_BASE_URL` | gateway do Router fora da produção (nome que o SDK lê) | não |

  - Só o endereço público do Adaflow pode ir ao front, como `NEXT_PUBLIC_ADAFLOW_URL`.
- **Verificar:** o `.env.example` do app e as leituras de ambiente.

### INT-14 · Token emitido para este app (`azp`) · O (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800))
- **Regra:**
  - Com a claim ligada no ambiente (`JWT_AUTHORIZED_PARTY_ENABLED` no user-service, desligada por padrão), o JWT
    renovado pela sessão `sso-app` traz `azp` com a origem do `redirect-url` validado no handoff
    (`https://<app>.adalink.app`, sem caminho).
  - Depois da verificação do INT-02, o servidor do app recusa o JWT cujo `azp` exista e seja diferente da própria
    origem.
  - Token sem `azp` ainda é aceito: sessões abertas antes da claim e o `#sso_token` do handoff não o trazem. O app
    só passa a exigir `azp` depois que a claim estiver ligada no ambiente há mais de 7 dias (o prazo da sessão).
  - A origem esperada vem da configuração do app, nunca do próprio token ou do pedido.
- **Verificar:** `git grep -n azp` no código do servidor; a comparação acontece depois do `createJwtVerifier` (ou
  equivalente) e antes de criar a sessão local.
- **Corrigir:** passe a origem pública do app em `authorizedParty` do `createJwtVerifier` (SDK 0.10). Exemplo em `kit/docs/INTEGRATED-APPS-GUIDE.md`, "Para qual app o token foi
  emitido (claim `azp`)".
- **Referência:** `adalink-integration-kit/templates/nextjs/src/modules/identity/infrastructure/adaflow-session.ts`,
  `adalink-platform/apps/user-service/src/lib/jwt-authorized-party.ts`

### INT-15 · Saída e troca de papel pelo webhook da organização · O (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800))
- **Regra:**
  - O app recebe o webhook de saída da organização (`POST /v1/organizations/current/webhooks`, cadastrado por quem
    tem `organizations.settings.update`) com os eventos `organization.member.removed` e
    `organization.member.role.changed`.
  - O endpoint confere `X-Adalink-Signature` (`sha256=<hex>`, HMAC-SHA256 do **corpo cru**) em tempo constante,
    antes de qualquer efeito.
  - Descarta repetição pelo `id` do evento (`X-Adalink-Event-Id`): a entrega é "ao menos uma vez" e sem ordem
    garantida.
  - Responde `2xx` em menos de 10 s e faz o trabalho pela outbox ou fila (ARQ-06).
  - Em `organization.member.removed`, encerra a sessão local da pessoa (`userId` = `sub` do JWT) naquela
    organização. Em `organization.member.role.changed`, limpa o cache de permissão; o papel do Adaflow continua não
    sendo permissão no app (INT-07).
  - O segredo `whsec_...` é de cada organização: fica cifrado por organização (SEG-04), nunca em código.
- **Verificar:** `git grep -n "X-Adalink-Signature\|organization.member.removed"`; a rota usa o corpo cru na
  assinatura, compara com `timingSafeEqual` e grava o `id` do evento.
- **Corrigir:** seguir `kit/docs/INTEGRATED-APPS-GUIDE.md`, "Aviso de saída e de troca de papel (webhook da
  organização)", que traz a verificação da assinatura.
- **Referência:** `adalink-integration-kit/templates/nextjs/src/app/hooks/adaflow/[organizationId]/route.ts`,
  `adalink-platform/apps/user-service/src/domain/organization-webhooks/`

---

## IA: inteligência artificial

### IA-01 · Nunca chamar provedor de modelo direto · O
- **Regra:**
  - Nenhum SDK de provedor (`openai`, `@anthropic-ai/sdk`, `@google/generative-ai` etc.) nem chamada HTTP direta a
    ele.
  - A IA passa pelo caminho aprovado (ver IA-02).
- **Verificar:** dependências e imports de SDKs de provedor; URLs `api.openai.com`, `api.anthropic.com` etc.
- **Corrigir:** trocar pelo caminho aprovado e remover a dependência.
- **Referência:** `Escudo/AGENTS.md` e `obracheck/AGENTS.md` (seção IA)

### IA-02 · Modelo pelo Router, especialista pelo Adaflow · O (decidido em 29/12/2026)
- **Regra:** a IA do app passa pela Adalink, que aplica créditos, política de modelos, DLP e governança da organização.
  - **Modelo direto: Adalink AI Router**, com o `@adaflow/router-sdk`. Vale para classificar, extrair, resumir, gerar
    texto, ler PDF ou imagem, `tools` do app e embeddings.
    - App com login pelo Adaflow usa a chave de **Aplicativo da Adalink** e envia o login da pessoa em `userToken`, em
      toda chamada feita por ela. Sem isso, o consumo vai para a organização dona do app.
    - Rotina sem pessoa logada, ou app de uma organização só, usa a chave de **aplicação** da organização.
    - A chave fica só no servidor, em `ADALINK_ROUTER_API_KEY`.
    - O Router não confere o JSON da resposta: o app valida antes de gravar.
  - **Especialista: `/v1/openai`** (`ADAFLOW_GATEWAY_URL`), com `model: assistant:<uuid>` e o `@adaflow/sdk`. Aceita saída
    estruturada (`response_format` com `json_schema`) e imagem como `data:` URL.
    (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): também `assistant:<slug>` (slug de plataforma ou `externalId` do especialista
    provisionado pelo app), especialistas listados em `GET /v1/openai/models`, imagem por URL `https://` e PDF como
    parte `file`.
  - **Modelo do catálogo no `/v1/openai` está obsoleto.** Em app existente é achado P3, com a migração no PRD. Em código
    novo, é divergência da regra.
  - **Ferramentas do app: especialista com MCP (caminho preferido).** É o mesmo caminho do chat e dos agentes do
    Adaflow:
    - O app expõe as próprias ferramentas como servidor MCP, cadastrado na organização com `contextTokenEnabled`.
    - Cria o especialista dele com `PUT /v1/specialists/external/:externalId`, já ligado ao servidor MCP.
    - Conversa pelo `/v1/openai` com `assistant:<uuid>`.
  - **No servidor MCP do app:**
    - Valida o token de contexto (60 s, `aud = adaflow-mcp:<id>`) pela JWKS.
    - Decide a permissão pelo vínculo local de `sub` e `organizationId` (INT-07); `metadata` e `chatId` são só
      contexto, nunca autorização.
    - Usa o cofre (`/v1/mcp-secrets/resolve`) para credenciais.
    - Liga a aprovação humana (`approval-policy`) nas ferramentas que escrevem. A aprovação aparece no stream AG-UI
      e é respondida em `POST /v1/pending-actions/:id/approve` ou `/deny`.
    - (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): aceita argumento mascarado pelo DLP da organização (`[REDACTED:TIPO]`) e devolve
      erro de argumento legível, sem quebrar; não depende de receber dado sensível em claro. Bloqueio de DLP volta
      ao modelo como `MCP_DLP_BLOCKED`.
  - **Limites a respeitar no desenho:**
    - O servidor MCP precisa de URL pública (`streamable-http` ou `sse`).
    - A ferramenta tem até 60 s.
    - Permissão negada volta como resultado `isError` com o motivo, e o modelo explica à pessoa.
    - Aprovação humana só existe no stream AG-UI. Hoje ele recusa `response_format`: extração estruturada e
      conversa com ação são chamadas separadas. (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): o AG-UI aceita `response_format` junto
      com a aprovação, numa chamada só.
    - Hoje PDF não entra na mensagem: extraia o texto no app ou suba no repositório de conhecimento do especialista
      (RAG). (na produção, após a promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): parte `file` com o PDF em base64 (IA-07).
    - `tools` do app não se misturam com especialista: com `assistant:` respondem
      `400 unsupported_parameter`. Para ferramenta usada pelo especialista, o caminho continua sendo o MCP.
  - **Tarefas agendadas** usam a API de agentes autônomos com o especialista, ou o Router com a chave de aplicação da
    organização.
  - **Motor à parte, opcional:** o app pode ter um segundo motor chamando o Vercel AI Gateway direto
    (`@ai-sdk/gateway`, `AI_GATEWAY_API_KEY`).
    - Desligado por padrão e ligado por organização na configuração do app.
    - Documentado num ADR.
    - Mesmo nele, auditoria e consumo vão ao Adaflow (INT-11).
    - Nunca o SDK do provedor direto (IA-01).
- **Verificar:** o base URL e a credencial das chamadas de IA; se existe o motor direto, se é opcional e se envia
  auditoria ao Adaflow.
- **Referência:**
  - `kit/docs/MIGRACAO-ROUTER.md` e `kit/skills/adaflow-router/SKILL.md`
  - `kit/docs/INTEGRATED-APPS-GUIDE.md`: seções 3.2 (especialistas), 3.4 e 3.5 (DLP nas ferramentas MCP).
  - `adalink-platform/docs/INTEGRATED-APPS-GUIDE.md`: seções 3.3 (especialista provisionado pelo app), "Token de
    contexto nas chamadas MCP", "Cofre de credenciais" e "Aprovação humana", que o guia do kit ainda não espelha.
  - `kit/docs/OPENAI-COMPAT.md`
  - `kit/skills/adaflow-assistants/SKILL.md`

### IA-03 · Um motor por pedido, sem troca silenciosa · O
- **Regra:**
  - A escolha do motor (Router, especialista do Adaflow ou o motor direto opcional) e do especialista é por organização, na configuração do
    app, não em variável de ambiente.
  - Num pedido responde um motor só: nunca os dois, e nunca há fallback escondido de um para o outro.
  - A falha aparece para a pessoa.
  - No ambiente ficam só `AI_ENABLED` e, se houver, `ADALINK_ROUTER_API_KEY`, `ADALINK_ROUTER_BASE_URL`,
    `ADAFLOW_SPECIALIST_ID` e `AI_GATEWAY_API_KEY`.
- **Verificar:** a lógica de escolha do motor e o tratamento de erro.
- **Referência:** `obracheck/architecture/DECISOES-F0.md` (D2/D3), `Escudo` (ADR-0502)

### IA-04 · Conteúdo externo é dado, IA não decide sozinha · O
- **Regra:**
  - Foto, PDF, e-mail, campo livre e resultado de ferramenta vão cercados como dado (`<untrusted>…</untrusted>`) e
    nunca são obedecidos.
  - Regras decidem; a IA sugere, extrai e explica.
  - Resultado de IA tem origem, confiança e limitação, e não altera decisão crítica (aprovação, valor, medição,
    score) sem revisão humana.
  - Imagem e vídeo gerados são ilustração: aparecem com rótulo visível de feitos por IA e nunca servem de medição
    nem de prova.
- **Verificar:** como o prompt monta conteúdo externo; onde a saída da IA grava estado; se a mídia gerada tem rótulo.
- **Corrigir:** cercar entradas e pôr uma etapa de revisão humana antes de gravar efeito.

### IA-05 · Custo e desligamento · O
- **Regra:**
  - Existe um interruptor (`AI_ENABLED`) e um orçamento (`AI_MONTHLY_TOKEN_BUDGET`, ou cota equivalente).
  - Cota esgotada é condição do cliente, não falha do sistema.
  - Há um runbook para desligar a IA.
- **Verificar:** as variáveis e o runbook.

### IA-06 · IA testada sem rede · R
- **Regra:** testes com modelo roteirizado determinístico e avaliação com dataset sintético.
- **Referência:** `obracheck/AGENTS.md` (seção 4)

### IA-07 · Recursos nativos no lugar de contornos · R
- **Regra:** o app usa o que o Router e o `/v1/openai` já fazem, com a governança da organização, em vez de reimplementar.
  No `/v1/openai`, PDF, imagem por URL, aprovação com JSON e `assistant:<externalId>` valem na produção só após a
  promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800).
  - **Ferramenta que só existe no app**, com modelo direto pelo Router: `tools`/`tool_choice` (function
    calling). O app executa a ferramenta e devolve o resultado numa mensagem `role: "tool"`, com o histórico
    inteiro. Nada de pedir no prompt um JSON de "ação" e interpretá-lo à mão. Não vale com
    `assistant:`; ferramenta que o especialista ou o chat do Adaflow também usam vai por MCP (IA-02).
  - **PDF**: parte `file` (`data:application/pdf;base64,...`), montada com `pdfPart`. No `/v1/openai`, até 5 de 10 MB,
    com teto de 12 MB somando as imagens.
  - **Imagem pública**: URL `https://` em `image_url`. A plataforma baixa com proteção contra SSRF; se o app baixar
    por conta própria, vale o SEG-03.
  - **Aprovação e JSON**: uma chamada só, no stream AG-UI com `response_format`.
  - **Especialista provisionado pelo app**: `model: assistant:<externalId>`, sem guardar UUID; para listar, use
    `GET /v1/openai/models`.
- **Verificar:** bibliotecas de PDF (`pdf-parse`, `pdfjs-dist`, `unpdf`) alimentando chamada de IA; `JSON.parse` do
  texto do modelo para decidir ação; download de imagem no app só para virar base64; duas chamadas para aprovação e
  extração do mesmo turno; listagem de `/v1/specialists` só para achar o UUID.
- **Corrigir:** trocar o contorno pelo recurso, seguindo `kit/docs/OPENAI-COMPAT.md` ("Ferramentas do app", "PDF
  na mensagem", "Imagens na mensagem", "Saída estruturada") e o passo a passo das skills `adaflow-router` e
  `adaflow-assistants`.
- **Referência:** `adalink-platform/apps/chat-service/src/application/openai-compat/` (`compat-app-tools.ts`,
  `compat-image-url-fetcher.service.ts`, `normalize-compat-messages.ts`)

---

## SEG: segurança e dados

### SEG-01 · Segredo fora do código · O
- **Regra:**
  - Segredo vem do ambiente, nunca do código.
  - O `.env` não é versionado; o `.env.example` traz só nomes e valores de mentira.
  - Um gate barra chaves conhecidas (AWS, GitHub, Stripe, Resend, Google, PEM, `whsec_`).
- **Verificar:** `git ls-files | grep -E '(^|/)\.env'` só lista `.env.example`; existe um gate de segredos no hook e
  no CI.
- **Corrigir:** copiar `tools/gates/check-secrets.sh`. Segredo que já foi commitado conta como vazado e precisa ser
  rotacionado.
- **Referência:** `obracheck/tools/gates/check-secrets.sh` (versão em lote, rápida no Windows)

### SEG-02 · Isolamento por organização em toda leitura e escrita · O
- **Regra:**
  - Todo dado de cliente carrega o id da organização (tenant), e todo acesso filtra por ele.
  - De preferência com RLS forçada no Postgres; senão, com uma camada única de acesso que injeta o filtro.
  - Arquivo, busca, evento e ferramenta de IA seguem a mesma regra.
- **Verificar:**
  - As tabelas têm coluna de tenant.
  - Existe RLS (`enable row level security` / `force`) ou um repositório central com filtro.
  - Existe teste de isolamento (SEG-02 + TST-02).
- **Corrigir:** migração com RLS e acesso por `withTenant`, como na régua.
- **Referência:** `obracheck/apps/api/migrations/0001_core.sql` (`obracheck_enable_tenant_rls`),
  `kernel/postgres-database.ts`

### SEG-03 · Rede de saída protegida (SSRF) · O
- **Regra:** URL que vem de pessoa, conteúdo ou conector passa por uma proteção que resolve o DNS, recusa IP privado
  e fixa o IP resolvido.
- **Verificar:** chamadas `fetch` ou HTTP com URL dinâmica e a presença de um módulo de SSRF.
- **Corrigir:** adotar `kernel/ssrf.ts` e `ssrf-transport.ts` da régua.
- **Referência:** `obracheck/apps/api/src/kernel/ssrf.ts`

### SEG-04 · Segredo de terceiro cifrado por organização · O
- **Regra:**
  - Credenciais de ERP, tokens OAuth e a sessão `sso-app` ficam cifrados com criptografia envelope e chave por
    organização (a organização entra como dado autenticado).
  - Nunca em texto puro no banco nem em log.
  - Chave única global não atende.
- **Verificar:** como o app guarda tokens de terceiros.
- **Corrigir:** adotar `kernel/secrets.ts` da régua (`LOCAL_MASTER_KEY` em dev, `KMS_KEY_ID` em produção).
- **Referência:** `obracheck/apps/api/src/kernel/secrets.ts`

### SEG-05 · Dependências com versão exata e lista permitida · O
- **Regra:**
  - Versão exata, sem `^` nem `~` (`.npmrc` com `save-exact=true`).
  - Cada dependência registrada em `tools/gates/allowed-dependencies.txt` com o motivo.
  - Sem dependência baixada de URL.
  - `pnpm audit --audit-level high` no CI.
- **Verificar:** `package.json` (ranges), `.npmrc`, o gate de dependências e o CI.
- **Corrigir:** fixar as versões, criar a lista e o gate `check-dependencies.sh`.

### SEG-06 · Cadeia de fornecimento fixada · O
- **Regra:** actions do GitHub fixadas por SHA de 40 caracteres e imagens Docker por `@sha256`.
- **Verificar:** `uses:` com tag (`@v4`) em `.github/workflows`; `image:` sem digest.
- **Corrigir:** gate `check-supply-chain.sh` e `tools/gates/pin-image.sh` da régua.

### SEG-07 · SQL só parametrizado · O
- **Regra:** SQL por tagged template, query builder ou ORM. Nunca concatenar dado de usuário, nem `unsafe` com ele.
- **Verificar:** `unsafe(`, `$queryRawUnsafe` e concatenação de string com SQL.
- **Corrigir:** gate `check-sql.sh`.
- **Armadilha (postgres.js):** use `${JSON.stringify(x)}::text::jsonb`, nunca `::jsonb` direto. O direto grava uma
  string JSON, não o objeto.

### SEG-08 · Log sem dado sensível · O
- **Regra:** nunca registrar conteúdo, token, senha, cookie, CPF, foto ou prompt. Log estruturado com redação
  configurada.
- **Verificar:** a configuração de `redact` do logger e `console.log` de objetos de pedido.

### SEG-09 · Cabeçalhos de segurança na web · O
- **Regra:** CSP fechada na própria origem, `frame-ancestors 'none'`, HSTS, `nosniff`, `Referrer-Policy` e
  `Permissions-Policy` mínima.
- **Verificar:** `next.config` (headers) ou um middleware.
- **Referência:** `obracheck/apps/web/next.config.ts`. Atenção: ela ainda usa `'unsafe-inline'` em
  `script-src`. O alvo é CSP com nonce; `'unsafe-inline'` conta como Parcial.

### SEG-10 · Privacidade e LGPD · R
- **Regra:** dados pessoais mapeados, base legal, retenção e documentos (privacidade, DPA, RIPD) quando houver dado
  sensível.
- **Referência:** `equilibra/docs/legal/`

---

## ARQ: arquitetura

### ARQ-01 · Camadas separadas · O
- **Regra:**
  - Regras de negócio puras (`domain/`).
  - Casos de uso que dependem de portas (`application/`).
  - Adaptadores (`infrastructure/`).
  - Domínio e aplicação não importam banco, HTTP, SDK externo nem `fetch`.
- **Verificar:** a estrutura de pastas e os imports de infraestrutura dentro de `domain/` e `application/`.
- **Corrigir:** extrair as regras para `domain/` e definir as portas em `application/ports.ts`.
- **Referência:** `Escudo/AGENTS.md` e `obracheck/AGENTS.md` (seção 2); regra de lint `layer-boundaries`

### ARQ-02 · Um caso de uso por arquivo, com autorização dentro · O
- **Regra:** cada ação é uma classe ou função `execute(principal, input)` que checa permissão no escopo do recurso
  antes de qualquer efeito.
- **Verificar:** onde a permissão é checada. Só na rota ou no guard não basta.

### ARQ-03 · Módulos não se importam · R
- **Regra:** os contextos conversam por eventos (outbox) ou por um registro de ferramentas, não por import direto.

### ARQ-04 · Contratos compartilhados e cliente tipado · O
- **Regra:**
  - Os schemas de entrada e saída (zod) ficam num pacote único usado por API, web e IA.
  - A web fala com a API por um cliente tipado (SDK gerado do OpenAPI).
- **Verificar:** existe um pacote de contratos e `fetch` cru para a própria API não aparece na web.
- **Referência:** `obracheck/packages/contracts` e `packages/sdk`

### ARQ-05 · Escrita auditada na mesma transação · O
- **Regra:**
  - Toda mudança de estado grava um registro de auditoria (só metadados) na mesma transação.
  - A trilha é imutável (encadeada por hash na régua).
- **Verificar:** existe uma trilha de auditoria e ela é chamada nos casos de uso de escrita.
- **Referência:** `obracheck/apps/api/src/infrastructure/postgres-audit-trail.ts`

### ARQ-06 · Efeito colateral pela outbox · O
- **Regra:**
  - E-mail, webhook, job e integração nascem na mesma transação da mudança (outbox) e saem por um relay.
  - O relay roda logo depois da resposta (`after` do Next), para a ação aparecer no Adaflow em segundos. O JWT
    emprestado vale 15 minutos: só uma rotina agendada perderia parte dos eventos.
  - Algo repete o que falhou: um processo contínuo (`pnpm worker`) ou, em hospedagem sem ele, como a Vercel, uma rotina
    agendada com segredo próprio.
  - Job com tentativas esgotadas vai para uma dead-letter consultável.
- **Verificar:**
  - Não há envio direto de e-mail ou HTTP dentro do caso de uso de escrita.
  - O ambiente publicado tem quem entregue a fila: worker no ar ou rotina agendada respondendo 200.
- **Referência:** `adalink-integration-kit/templates/nextjs/src/server/deliver-soon.ts` e
  `src/app/hooks/deliveries/route.ts`

### ARQ-07 · Configuração validada na subida · O
- **Regra:** o ambiente é lido e validado por schema (zod) num ponto só; faltou variável obrigatória, o processo
  não sobe.
- **Verificar:** existe um `readEnv` com schema; não há `process.env.X` espalhado.
- **Referência:** `obracheck/apps/api/src/kernel/config.ts`

### ARQ-08 · Erros tipados · O
- **Regra:**
  - Erro de domínio é uma classe com código estável (`ErrorCode`) e mensagem no formato "Expected X, got Y".
  - A interface decide pelo código, nunca pela mensagem.
  - `catch` loga (com `errorFields`), relança, ou explica com `// catch-sem-log: <motivo>`.
- **Verificar:** `throw "..."`, `throw new Error` genérico em domínio e `catch` vazio.
- **Referência:** `obracheck/apps/api/src/kernel/errors.ts`

### ARQ-09 · Identificadores UUID v7 · R
- **Regra:** os ids internos são UUID v7, gerados na aplicação.

---

## QUA: qualidade de código

### QUA-01 · TypeScript estrito · O
- **Regra:**
  - `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `useUnknownInCatchVariables`, `noUnusedLocals` e
    `noUnusedParameters`.
  - Sem `any`, sem `!` fora de teste e sem `as` para calar tipo (use parse ou guard).
  - Sem `@ts-ignore`.
- **Verificar:** o `tsconfig` e uma busca por `: any`, `as ` e `@ts-ignore`.
- **Referência:** `obracheck/tsconfig.base.json`

### QUA-02 · Lint com tipos e limites de tamanho · O
- **Regra:**
  - Lint type-aware (oxlint `--type-aware` na régua).
  - Complexidade cognitiva ≤ 14 por função.
  - Função ≤ 60 linhas em domínio e aplicação, ≤ 100 no resto; profundidade ≤ 4.
  - Arquivo ≤ 300 linhas (decidido em 18/12/2026). Arquivo antigo maior não pode crescer (catraca) e é dividido
    quando for alterado.
  - `no-floating-promises` e `switch-exhaustiveness-check` ligados.
- **Verificar:** a configuração de lint e a contagem de linhas por arquivo.
- **Referência:** `obracheck/.oxlintrc.json`

### QUA-03 · Formatação única · O
- **Regra:** Prettier com `printWidth` 120, aspas duplas, `trailingComma: all` e LF.
- **Verificar:** `.prettierrc` e `pnpm exec prettier --check .`
- **Referência:** `obracheck/.prettierrc`

### QUA-04 · Catraca de qualidade · R
- **Regra:**
  - Contagens de `any`, `!`, `as` e supressões por arquivo não podem crescer.
  - A baseline só afrouxa com `--force` e justificativa.
- **Referência:** `obracheck/tools/quality/ratchet.ts`

### QUA-05 · Supressão de lint com motivo · O
- **Regra:** só `// oxlint-disable-next-line <regra> -- <motivo>` (ou `eslint-disable-next-line` com motivo). Diretiva
  sem uso reprova.

### QUA-06 · Responsabilidade única · O
- **Regra:**
  - Um arquivo, um motivo para mudar: um caso de uso, um adaptador, um componente.
  - Arquivo que junta responsabilidades é dividido antes de crescer.

### QUA-07 · Comentário explica o porquê · R
- **Regra:**
  - Sem referência a card, ticket ou pessoa.
  - `TODO` só no formato `TODO(área): motivo`.
- **Referência:** `obracheck/tools/gates/check-comments.sh`

### QUA-08 · Sem repetição nem código sem uso · O
- **Regra:**
  - Trecho igual em dois lugares vira uma função, um hook ou um componente, no lugar que os dois já importam.
  - Exportação, arquivo, parâmetro ou variável que ninguém usa sai na mesma PR. Uso só em teste não conta.
- **Verificar:** `npx jscpd src --min-tokens 60` e `npx knip`; cada achado é corrigido ou explicado na PR.

---

## TST: testes

### TST-01 · Cobertura mínima imposta · O
- **Regra:**
  - Domínio e aplicação com 100% (linhas, ramos e funções).
  - Demais camadas com 80%.
  - Web com 90%.
  - Os limites ficam na configuração do Vitest ou do Jest, e o CI reprova abaixo deles.
- **Verificar:** `coverage.thresholds` na configuração.

### TST-02 · Testes de permissão e isolamento · O
- **Regra:** todo caso de uso tem teste de autorização negativa (quem não pode é barrado) e de isolamento entre
  organizações. Quando houver escopo menor que a organização (obra, projeto, unidade), também testa que quem tem
  acesso a um não vê o outro.
- **Verificar:** testes com nomes de negação e de outro tenant nos casos de uso.

### TST-03 · Integração com banco real · O
- **Regra:**
  - Testes de integração rodam contra Postgres real (Docker), com migrações e RLS.
  - O banco de teste tem nome terminado em `_test`.
- **Verificar:** existe uma suíte de integração e um comando (`pnpm test:int`).

### TST-04 · Convenções de teste · R
- **Regra:**
  - Testes ao lado do código (`*.test.ts`); fakes em `*.test-support.ts`.
  - Títulos únicos por arquivo, em pt-BR, descrevendo comportamento.
  - Acessibilidade verificada por papéis e labels.

### TST-05 · Verificação funcional · R
- **Regra:** e2e (Playwright) dos fluxos principais, ou roteiro de verificação manual registrado.

---

## OPS: operação e sustentação

### OPS-01 · Um comando para subir localmente · O
- **Regra:**
  - Um comando (ex.: `pnpm dev:local`) cria o `.env`, sobe as dependências, migra, aplica a carga sintética e sobe o
    app.
  - A carga é fictícia, idempotente e recusa produção.
- **Verificar:** o script e a seção "Rodar localmente" no README.
- **Referência:** `obracheck/scripts/dev-local.mjs` e `obracheck/apps/api/src/seed/`

### OPS-02 · Runtime e gerenciador padronizados · O
- **Regra:**
  - Node 22 (`.nvmrc` e `engines`) e pnpm 10 (`packageManager`).
  - `.npmrc` com `save-exact=true` e `engine-strict=true`.
  - Sem `package-lock.json` de npm.
- **Verificar:** `package.json`, `.nvmrc`, `.npmrc` e o lockfile.

### OPS-03 · Logs estruturados e observabilidade · O
- **Regra:**
  - Logger estruturado (pino): campos primeiro, mensagem curta e fixa.
  - Sentry para erros; OpenTelemetry para traços.
  - Endpoint `/health`.
- **Verificar:** as dependências e a inicialização.

### OPS-04 · Migrações versionadas · O
- **Regra:**
  - Migrações em arquivo, versionadas e aplicadas por comando.
  - Reversíveis quando viável.
  - Nunca alterar uma migração já aplicada.
- **Verificar:** a pasta de migrações e o script `migrate`.

### OPS-05 · Feature flags · R
- **Regra:** recurso novo ou arriscado atrás de uma flag, desligável sem deploy.

### OPS-06 · Runbooks mínimos · O
- **Regra:** `docs/runbooks/` com, no mínimo:
  - desligar a IA;
  - fila travada e dead-letter;
  - restaurar backup;
  - rotacionar segredos;
  - SLOs e alarmes;
  - primeiro deploy.
- **Verificar:** os arquivos existem.

### OPS-07 · Matriz de variáveis de ambiente · O
- **Regra:** `.env.example` com todas as variáveis, agrupadas e comentadas, e uma matriz (variável × app × ambiente ×
  segredo) na documentação de infra.
- **Referência:** `obracheck/infra/README.md`

---

## PRO: processo (commits, PR, CI)

### PRO-01 · Mensagem de commit · O
- **Escopo:** commits de merge não contam.
- **Regra:**
  - Assunto no imperativo, em pt-BR, com 10 a 72 caracteres; prefixo `tipo(escopo):` é tolerado.
  - Sem linhas `Co-authored-by`, `Signed-off-by`, `Generated with` ou de sessão de agente.
- **Verificar:** `git log -50 --format=%B` e o hook `commit-msg`.
- **Corrigir:** copiar `.githooks/commit-msg` e `tools/check/commit-msg.sh`.

### PRO-02 · Hooks locais · O
- **Regra:**
  - Ativados por `prepare: git config core.hooksPath .githooks`.
  - O pre-commit roda formatação, lint do que está no índice e gates rápidos, em segundos.
  - O pre-push roda o que o CI roda sem banco.
  - `--no-verify` não é rotina.
- **Referência:** `obracheck/.githooks/` e `obracheck/tools/check/`

### PRO-03 · CI que repete o local · O
- **Regra:**
  - O CI roda formatação, lint, typecheck, testes com cobertura, integração com Postgres, gates e
    `pnpm audit`.
  - `permissions: contents: read` e `persist-credentials: false`.
  - Dependabot semanal.
- **Verificar:** `.github/workflows/`

### PRO-04 · Template de PR · O
- **Regra:** Problema · O que muda · Como testar (passos e resultado esperado) · Risco e o que ficou de fora ·
  Verificação · checklist dos 26 eixos.
- **Referência:** `obracheck/.github/pull_request_template.md`

### PRO-05 · Um comando de verificação · O
- **Regra:** `pnpm check` roda tudo o que o CI roda. Nada é entregue com o check vermelho.

---

## DOC: documentação

### DOC-01 · README padronizado · O
- **Regra:** seções Por que, Recursos, Começo rápido (Rodar localmente), Como funciona, Arquitetura, Configuração,
  Desenvolvimento, Regras da casa, Deploy e Documentos.

### DOC-02 · Constituição do repositório · O
- **Regra:**
  - `AGENTS.md` (regras de código para pessoas e agentes) e `CLAUDE.md` (instruções de trabalho, apontando para o
    `AGENTS.md`).
  - Em conflito, vale o `AGENTS.md`.
- **Referência:** `obracheck/AGENTS.md`

### DOC-03 · Decisões registradas · O
- **Regra:** `docs/adr/` com template (`0000-template.md`) e um ADR por decisão de arquitetura, stack ou integração.

### DOC-04 · Relatório dos 26 eixos · R
- **Regra:** `docs/qualidade/relatorio-26-eixos.md` com nota de 0 a 5 por eixo, cada uma baseada em comando rodado
  (ver a lista de eixos no README).

### DOC-05 · Estado atual para troca de turno · R
- **Regra:** `docs/ESTADO-ATUAL.md` com o que está feito, o que está pendente e por onde continuar, atualizado a cada
  entrega.

---

## UX: interface

### UX-01 · Idioma · O
- **Regra:**
  - Identificadores em inglês.
  - Interface, comentários, documentação e títulos de teste em pt-BR com acentuação correta.

### UX-02 · Acessibilidade WCAG 2.2 AA · O
- **Regra:**
  - Status nunca só por cor (sempre rótulo e ícone).
  - Alvo mínimo de 44 px, foco visível e link "ir para o conteúdo".
  - Formulários com label.
- **Verificar:** testes por papel e label; tokens de cor; tamanho dos botões.

### UX-03 · Estados de tela · O
- **Regra:** toda tela trata carregando, vazio, erro e, quando houver uso em campo, offline. O erro mostra o
  "código para o suporte" (o id do pedido, que liga a tela ao log), e nada além disso de técnico.

### UX-04 · Design system por tokens · R
- **Regra:** cores, espaços e tipografia por tokens semânticos, sem hex solto em componente, e paridade com o canvas
  de telas.

### UX-06 · Controle do design system · O
- **Regra:**
  - Botão, campo de texto e lista de opções vêm de `src/components/ui`. Nenhuma tela usa `<button>`, `<input>`,
    `<select>` ou `<textarea>` direto.
  - Se faltar um componente, ele nasce em `src/components/ui` e as telas o reaproveitam.
- **Verificar:** `no-restricted-syntax` em `templates/nextjs/eslint.config.mjs`.

### UX-05 · Erro sem detalhe técnico · O
- **Regra:**
  - A tela nunca mostra stack, URL interna, SQL nem id de registro interno.
  - A única exceção é o código para o suporte do UX-03, rotulado como tal.
  - Cota esgotada é aviso, não erro.

---

## Decisões de 18/12/2026

| Tema | Decisão |
|---|---|
| Caminho da IA | Pelo Adaflow: `/v1/openai`, com ferramentas do app por especialista e MCP; motor direto no Vercel AI Gateway só como opcional por organização (IA-02) |
| Nomes das variáveis | Prefixo `ADAFLOW_`, tabela do INT-13 |
| `@adaflow/sdk` | Obrigatório, 0.10 ou mais novo (INT-12) |
| Motor e especialista | Escolha por organização na configuração do app; no ambiente só `AI_ENABLED`, `ADAFLOW_SPECIALIST_ID` e `AI_GATEWAY_API_KEY` (IA-03) |
| Tamanho de arquivo | 300 linhas (QUA-02) |
| Auditoria, DLP, compliance e governança | Tudo vai ao Adaflow (INT-11) |

Mudou em 29/12/2026: modelo direto passa pelo Adalink AI Router (`@adaflow/router-sdk`), e o `/v1/openai` fica para especialistas (IA-02). A primeira linha da tabela acima vale só para especialistas.
