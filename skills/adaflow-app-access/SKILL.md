---
name: adaflow-app-access
description: Protege este app com o login da Adaflow (OAuth por app). Use quando o pedido for fazer um servidor MCP ou uma API do app aceitar só quem a Adaflow liberou, validar o token de acesso emitido para o app, servir os metadados de recurso protegido ou responder 401/403 no formato dos clientes MCP (claude.ai, ChatGPT, Claude Code).
allowed-tools: Read, Edit, Write, Bash, Glob, Grep
---

# App protegido pelo login da Adaflow

Faz a Adaflow decidir quem entra neste app. A pessoa conecta o app no claude.ai,
no ChatGPT ou no Claude Code com o login da conta dela; a Adaflow confere se ela
tem permissão de uso do app e emite um token de acesso só para ele. O app confere
esse token em cada requisição com `createResourceServer` do `@adaflow/sdk`
(>= 0.13).

Não confunda com o SSO handoff (skill `adaflow-sso`), que autentica a pessoa num
app de navegador. Aqui o app é o recurso que recebe chamadas de um cliente OAuth.

## Pré-requisitos

- O login para apps precisa estar ligado no ambiente. Confira antes de começar:
  `GET <origem do Adaflow>/.well-known/oauth-authorization-server/v1/auth` responde
  200 quando está ligado e 404 quando não está. Com 404, ninguém consegue entrar no app.
- O app precisa estar cadastrado na Adaflow, no ar, com o **recurso protegido**
  configurado: a URL do recurso (ex.: `https://meu-app.adalink.app/api/mcp`) e os
  escopos (formato `dominio.acao`, ex.: `po.read`). Quem cadastra é a central da
  Adalink. Sem esse cadastro o login responde que o recurso não existe.
- A URL precisa ser `https` num domínio `adalink.ai` ou `adalink.app`, sem porta,
  sem query e sem fragmento.
- Quem pode entrar é definido na Adaflow, na tela de permissões do aplicativo
  (seção "Acesso por login"), por pessoa, time ou papel.

## Passos de implementação

1. Instale o SDK: `pnpm add @adaflow/sdk`.

2. Crie o verificador, um por processo (ele guarda as chaves públicas em cache):

   ```ts
   // src/lib/adaflow-resource.ts
   import { createResourceServer } from '@adaflow/sdk';

   export const resource = createResourceServer({
     app: 'meu-app',                                   // slug do app na Adaflow
     resource: 'https://meu-app.adalink.app/api/mcp',  // IDÊNTICA à URL cadastrada
     scopes: ['meuapp.read', 'meuapp.write'],          // os mesmos nomes do cadastro
   });
   ```

3. Sirva os metadados no caminho de `resource.metadataPath`, que é
   `/.well-known/oauth-protected-resource` mais o caminho do recurso. No Next.js,
   para o recurso `/api/mcp`:

   ```ts
   // src/app/.well-known/oauth-protected-resource/api/mcp/route.ts
   import { resource } from '@/lib/adaflow-resource';

   export const GET = () => resource.metadataResponse();
   ```

4. Confira cada requisição da rota protegida, antes de qualquer trabalho:

   ```ts
   const auth = await resource.verify(request, { scopes: ['meuapp.read'] });
   if (!auth.ok) {
     logger.warn({ reason: auth.reason }, 'acesso recusado');
     return auth.response;
   }
   const { sub, organizationId, scopes, clientId } = auth.identity;
   ```

   Devolva `auth.response` como está: o 401 leva o header que faz o cliente
   iniciar o login, e o 403 diz qual escopo faltou. `auth.reason` é o motivo
   técnico, só para o log.

5. Fora de produção, aponte para o ambiente certo com as envs `ADAFLOW_ISSUER`
   (ex.: `https://adaflow-homolog.adalink.app/v1/auth`) e, se precisar,
   `ADAFLOW_JWKS_URL`. Sem elas vale produção.

## Regras

- Não aceite token em query string, cookie ou corpo. Só `Authorization: Bearer`.
- Não repita no app a regra de quem pode entrar: ela mora na Adaflow. O que cada
  escopo libera dentro do app é decisão do app.
- Separe os dados por `identity.organizationId`. Só a organização dona do app
  recebe token hoje, mas o filtro não custa nada e evita vazamento se isso mudar.
- O token vale 15 minutos e é conferido sem consultar a plataforma: quem perde o
  acesso continua entrando até ele vencer. Ação que não tolera essa janela precisa
  de conferência própria.
- `identity.email`, `name` e `role` chegam `undefined`: o token de acesso não os
  carrega. Use `sub` como identificador da pessoa.
- O token do app não serve para chamar a API da Adaflow. Para isso, use a
  credencial do próprio app no `AdaflowClient`.
- Nunca grave o token em log, banco ou resposta.

## Como conferir

- `GET <metadataPath>` responde 200 com `resource` igual à URL cadastrada e
  `authorization_servers` apontando o emissor da Adaflow.
- Chamada sem token responde 401 com
  `WWW-Authenticate: Bearer resource_metadata="..."`.
- Conectar o app no claude.ai ou no Claude Code abre o login da Adaflow; depois do
  aceite, a chamada passa. Pessoa sem permissão de uso do app é barrada no login,
  não no app.
- Token de outro app ou o JWT de login da plataforma respondem 401.
