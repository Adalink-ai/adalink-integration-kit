---
name: adaflow-sso
description: Integra este app ao SSO do Adaflow (handoff). Use quando o pedido for autenticar o app via Adaflow/Adalink, implementar login SSO com handoff, consumir o fragment sso_token, renovar JWT expirado, conferir o azp do token ou receber o webhook de saída e troca de papel de membro da organização.
allowed-tools: Read, Edit, Write, Bash, Glob, Grep
---

# Integração com Adaflow SSO (handoff)

Implementa a autenticação deste app usando o Adaflow como Identity Provider.
Fonte de verdade dos contratos: o
[guia de apps integrados](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/INTEGRATED-APPS-GUIDE.md)
— seção 1. Leia-a antes de implementar; em caso de divergência, o guia
prevalece sobre esta skill.

## Pré-requisitos

- O app DEVE ser servido em `https` num domínio `adalink.ai` / `adalink.app`
  (ou subdomínio). Em dev, `http://localhost` é aceito.
- Nenhum cadastro prévio é necessário — a autorização é pela allowlist de
  domínio, não por registro de app.

## Passos de implementação

Use `createSsoSession` do `@adaflow/sdk` (>= 0.9, com `backendSession: true`
e `createSsoSessionProxy` no backend do app) — ele encapsula storage do
token, `Authorization`, renovação em 401 e as proteções anti-loop de redirect.
NÃO reimplemente esse miolo à mão; o interceptor manual "401 → refaz handoff"
já causou loop infinito de redirect em produção (ver armadilhas abaixo).

1. **Sessão** (módulo compartilhado do app):

   ```ts
   import { createSsoSession } from '@adaflow/sdk';

   export const session = createSsoSession({
     adaflowUrl: 'https://<adaflow>',
     callbackUrl: '/auth/callback', // default
     authUrl: '/api/adaflow-auth', // backend do próprio app (passo 1b)
     backendSession: true, // sessão de 7 dias só no backend, como o guia exige
     onSessionLost: () => {
       // renovação automática esgotada — mostre a tela de "Entrar".
       // NÃO redirecione ao handoff daqui: recriaria o loop.
     },
   });
   ```

1b. **Backend do app** (Next.js: `app/api/adaflow-auth/[...path]/route.ts`) —
   guarda a sessão de 7 dias num cookie `httpOnly` cifrado. O segredo fica só
   no servidor e nunca em `NEXT_PUBLIC_*`:

   ```ts
   import { createSsoSessionProxy } from '@adaflow/sdk';

   const proxy = createSsoSessionProxy({
     gatewayUrl: process.env.ADAFLOW_GATEWAY_URL!,
     secret: process.env.ADAFLOW_SESSION_SECRET!, // 32+ caracteres
     secure: process.env.NODE_ENV === 'production',
   });
   export const GET = (req: Request) => proxy.handleOrNotFound(req);
   export const POST = GET;
   ```

   **App novo: nenhum token no navegador (SDK 0.10).** Passe
   `serverLogin: { adaflowUrl, appUrl }` ao `createSsoSessionProxy`. O botão
   "Entrar" vira um link para `/api/adaflow-auth/login?returnTo=/caminho`, a
   página de callback chama `completeServerLogin({ authUrl })`, e as rotas do app
   usam `await proxy.getJwt(request)` (`null` = 401;
   `SsoSessionUnavailableError` = 503). Nesse modo os passos 2 a 5 não se
   aplicam, e toda rota que escreve confere o header `Origin`.

2. **Botão de login** — `session.login()` redireciona ao handoff.

3. **Página de callback** (`/auth/callback`) — `session.completeLogin()`
   consome o `#sso_token`, guarda o JWT de 15 minutos no `sessionStorage`,
   troca o `#sso_code` pelo backend do app e limpa a URL do histórico. NUNCA
   logar o token.

4. **Chamadas à API** — `session.fetch(url, init)` anexa o
   `Authorization: Bearer <jwt>` (produção:
   `https://zeus.adalink.app`) e trata o 401 sozinho: refaz o
   handoff com guarda de cooldown, ignora 401 atrasado de token antigo e
   garante um único redirect por ciclo. Com sessão viva no Adaflow a
   renovação é transparente (sem digitar senha).

5. **UI reativa** (React) —
   `useSyncExternalStore(session.subscribe, session.getJwt, () => null)`.

6. **Conferir para qual app o token foi emitido (`azp`).** **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**, e só depois que o ambiente ligar
   `JWT_AUTHORIZED_PARTY_ENABLED` no user-service (desligada por padrão).
   O JWT renovado pela sessão `sso-app` passa a trazer a claim `azp` com a
   origem do `redirect-url` validado no handoff. No servidor, passe a
   origem do app em `authorizedParty` do `createJwtVerifier` (SDK 0.10): ele
   recusa o token emitido para outro app. Aceite token
   **sem** `azp` por enquanto (sessões anteriores e o `#sso_token` não o
   trazem); só use `requireAuthorizedParty` depois que a claim estiver ligada há mais de 7 dias. Não
   mude a checagem de `aud`: ela continua igual ao `iss` em todos os tokens.

7. **Saída e troca de papel (webhook da organização).** **Disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)**. Um ADMIN (`organizations.settings.update`)
   cadastra `POST /v1/organizations/current/webhooks` com a URL https pública
   do app e os eventos `organization.member.removed` e
   `organization.member.role.changed`; o segredo `whsec_...` volta só nessa
   resposta. O app confere o corpo cru com `verifyWebhook` (SDK 0.10), responde `2xx` em até 10 s, descarta repetição pelo `id`
   (`X-Adalink-Event-Id`) e, ao receber o evento, derruba a sessão própria da
   pessoa (`userId` = `sub` do JWT) ou atualiza o cache de permissão. O papel
   do Adaflow no evento continua não sendo permissão no app.

### Armadilhas (se por algum motivo for implementar à mão)

Três erros que causaram loop infinito de redirect em produção, todos
disparados justamente com sessão viva no Adaflow (a volta do handoff é
instantânea) e respostas 200/401 misturadas nas chamadas paralelas:

1. Guarda de retry liberada por "alguma chamada deu 200" — cada 200 rearma a
   guarda e o próximo 401 redireciona de novo. A guarda deve ser POR TEMPO
   (cooldown, ex.: 60s).
2. Reagir a 401 de uma request enviada com token que já não é o corrente —
   derruba a sessão recém-renovada. Amarre o 401 ao token da request.
3. Vários 401 concorrentes disparando vários redirects — single-flight.

E no servidor do app, se ele valida o JWT perguntando ao gateway: gateway
inacessível deve responder `503`, nunca `401` — um 401 falso por instabilidade
derruba a sessão do usuário e alimenta o loop.

## Regras

- O JWT do usuário logado é SEMPRE preferido sobre app token — ver seção
  "Credenciais" do guia. App token (`x-ada-token`) só em server-to-server.
- O token trafega SÓ via fragment (`#sso_token=`) — nunca em query string,
  cookie cross-domain ou header no redirect.
- `/sso/finish` + `POST /v1/auth/sso/handoff/exchange` são internos do
  white-label — NÃO usar em app parceiro.
- A troca do `sso_code` e a renovação saem do backend do app
  (`createSsoSessionProxy`). Na homolog e, na produção, depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)
  o gateway libera CORS de `https://<app>.adalink.app` direto do navegador, sem
  credenciais, só em `POST /v1/auth/partner/handoff/exchange`,
  `GET /v1/auth/token` e `POST /v1/auth/sign-out`; isso não muda a regra de
  guardar a sessão de 7 dias só no backend.

## Validação

1. Fluxo feliz: logado no Adaflow → redirect → app recebe token → chamada a
   `GET /v1/autonomous-agents` responde 200.
2. Sem sessão: deslogado → handoff manda para `/login?returnTo=...` → após
   login volta e entrega o token.
3. Segurança: conferir que a URL do browser NÃO contém `sso_token` após o
   callback (fragment limpo) e que o token não aparece em logs.
4. Expiração: forçar 401 (token inválido) e conferir que o app refaz o
   handoff sem loop infinito.
5. Na homolog e, na produção, depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800), com a claim ligada: um JWT
   com `azp` de outra origem é recusado, e um sem `azp` ainda passa.
6. Webhook (na homolog e, na produção, depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800)): corpo com assinatura errada é recusado; o mesmo `id` entregue duas
   vezes tem efeito uma vez só; remover a pessoa da organização derruba a
   sessão dela no app.
