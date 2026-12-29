# Meu app

App integrado ao [Adaflow](https://github.com/Adalink-ai/adalink-integration-kit), criado com `pnpm create adaflow-app`
e no [padrão Adalink para apps](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/PADRAO-APPS.md).

## O que já vem pronto

- **Login pelo Adaflow** com a sessão só no servidor. Nenhum token chega ao navegador.
- **Papéis próprios do app** (`ADMIN`, `EDITOR`, `VIEWER`). O papel da pessoa no Adaflow não vale aqui.
- **Isolamento entre organizações** no Postgres, com RLS forçada: esquecer um filtro não vaza dado.
- **Trilha e fila de saída** gravadas junto com a mudança. A auditoria chega ao Adaflow logo depois da resposta.
- **Webhook da organização**, que encerra o acesso de quem saiu.
- **`pnpm check`**: formatação, gates, lint com limite entre camadas, tipos, testes com cobertura e build.
- **Um módulo de exemplo** (`notes`), para copiar e depois [remover](#remover-o-exemplo).

## Rodar localmente

Precisa de Node 22, pnpm 10 e Docker.

```bash
pnpm install
pnpm dev:local     # cria o .env com segredos novos, sobe o Postgres, migra, abre o app e o worker
```

O app fica em http://localhost:3000. Para entrar, habilite a sua organização, com o id dela no Adaflow:

```bash
pnpm org:enable --id <uuid da organização> --name "Minha empresa" --admin voce@empresa.com
```

A pessoa de `--admin` vira a primeira administradora ao entrar. As outras entram como `VIEWER`:

```bash
pnpm member:set --org <uuid da organização> --email pessoa@empresa.com --role EDITOR
```

| Comando                          | Para que serve                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| `pnpm check`                     | Tudo o que o CI roda e que não precisa de banco                                    |
| `pnpm test:int`                  | Isolamento, fila e webhook contra o Postgres local (`docker compose up -d --wait`) |
| `pnpm db:migrate`                | Aplica as migrações                                                                |
| `pnpm outbox list <organização>` | Mostra o que não foi entregue ([runbook](docs/runbooks/operacao.md))               |

## Arquitetura

```
src/modules/<módulo>/domain          regras puras
src/modules/<módulo>/application     um caso de uso por arquivo; autoriza antes de tudo; declara as portas
src/modules/<módulo>/infrastructure  implementa as portas (banco, SDK)
src/kernel                           ambiente, banco, permissão, trilha, fila, log, erro
src/server                           sessão, conferência de origem e formato de erro das rotas
src/worker                           entrega da fila de saída
src/app, src/components              telas e rotas; o Astryx só entra por src/components/ui
```

O lint reprova import que fure essas camadas. As decisões estão em [docs/adr](docs/adr).

**Quem saiu da organização perde o acesso no pedido seguinte.** O cookie não tem lista de sessões, então cada pedido
confere o vínculo no banco. O webhook marca o vínculo como encerrado, e entrar de novo não o reabre: use
`pnpm member:set`.

**Se o Adaflow não responde**, a rota devolve 503 e a página mostra um aviso. Ninguém é desconectado.

## Configuração

Cada variável está explicada em [.env.example](.env.example). O app não sobe se faltar alguma, e diz qual.

## Deploy

A fila sai logo depois de cada resposta. Falta só quem repita o que falhou ([ADR 0004](docs/adr/0004-entrega-logo-depois-da-resposta.md)):

- **Na Vercel:** `vercel.json` já traz a rotina agendada. Configure `CRON_SECRET` e não rode worker.
- **Em servidor próprio:** dois processos do mesmo código, `pnpm start` (depois de `pnpm build`) e `pnpm worker`.

O passo a passo do primeiro deploy, a troca de segredos e a fila parada estão em
[docs/runbooks/operacao.md](docs/runbooks/operacao.md).

- `GET /health`: o processo responde. Use para reiniciar.
- `GET /health/ready`: o banco responde e o usuário dele está sujeito à RLS. Use para receber tráfego.

## Conversar com um especialista

O modelo não traz tela de chat. Numa rota sua, com a sessão que `protectedRoute` já entrega:

```ts
import { AdaflowClient } from "@adaflow/sdk";

const client = new AdaflowClient({ jwt: session.token, baseUrl: getEnv().ADAFLOW_GATEWAY_URL });
const answer = await client.chat.create({
  model: "assistant:<uuid do especialista>",
  messages: [{ role: "user", content: question }],
});
```

Fluxo contínuo, PDF e resposta em JSON estão no
[README do SDK](https://github.com/Adalink-ai/adalink-integration-kit/tree/main/packages/sdk).

## Chamar um modelo de IA

Classificar, extrair, resumir ou gerar texto passa pelo Adalink AI Router. O modelo não traz a dependência: acrescente
`@adaflow/router-sdk` com versão exata e `ADALINK_ROUTER_API_KEY` em `src/kernel/env.ts`. A chave é a de um Aplicativo
da Adalink, e o login da pessoa vai em cada chamada:

```ts
import { createRouter } from "@adaflow/router-sdk";

const router = createRouter({ apiKey: getEnv().ADALINK_ROUTER_API_KEY });
const answer = await router.chat.completions.create(
  { model: "adalink/auto", messages: [{ role: "user", content: text }] },
  { userToken: session.token },
);
```

O cadastro do aplicativo está no
[roteiro do Router](https://github.com/Adalink-ai/adalink-integration-kit/blob/main/docs/MIGRACAO-ROUTER.md).

## Remover o exemplo

Copie `notes` para o seu primeiro módulo antes de apagar. Depois:

1. Apague `src/modules/notes`, `src/app/api/notes`, `src/components/note-form.tsx` e a migração `*_notes_example`.
   Se ela já rodou num banco que você vai manter, crie uma migração com `DROP TABLE notes`.
2. Tire `Note` do `prisma/schema.prisma` e rode `pnpm exec prisma generate`.
3. Troque `note.read` e `note.write` em `src/kernel/access.ts` e `noteCreated` em `src/kernel/audit.ts`.
4. Refaça `src/app/page.tsx` e aponte para o seu módulo os testes que usam notas: `src/server/routes.test.ts`,
   `src/components/components.test.tsx`, `src/worker/deliver-audit-event.test.ts` e `tests/integration`.

`pnpm check` e `pnpm test:int` mostram o que ficou para trás.
