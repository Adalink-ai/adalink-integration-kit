# Adalink Integration Kit

Kit oficial para integrar apps parceiros e de clientes ao Adaflow, a
plataforma de IA da Adalink: documentação, plugin do Claude Code, skills de
agente, SDK TypeScript (`@adaflow/sdk`, usado junto do
[`@adaflow/router-sdk`](https://github.com/Adalink-ai/router-sdk) para modelos de IA), servidor MCP (`@adaflow/mcp`), CLI de
scaffold (`create-adaflow-app`) e template NextJS pronto para produção.

## Plugin do Claude Code

O jeito mais rápido de usar o kit: um plugin que traz as skills de integração,
comandos e o servidor MCP do Adaflow.

```bash
# dentro do Claude Code
/plugin marketplace add Adalink-ai/adalink-integration-kit
/plugin install adaflow@adalink
```

Na instalação, o Claude Code pede o app token do Adaflow (guardado como
credencial sensível). O plugin entrega:

| Componente | O que faz |
|---|---|
| Skills (`skills/`) | As skills de integração abaixo e a de auditoria do padrão, ativadas automaticamente pelo contexto do pedido |
| `/adaflow:new-app <nome>` | Cria um app a partir do template NextJS via `create-adaflow-app` |
| `/adaflow:integrate <superfície>` | Implementa `sso`, `app-access`, `assistants`, `agent`, `router`, `knowledge` ou `governance` no app atual |
| `/adaflow:doctor` | Valida credencial, gateway, acesso a especialistas/agentes e saldo |
| `/adaflow:audit` | Audita o app contra o [padrão Adalink](./docs/PADRAO-APPS.md) e gera o PRD de adequação |
| MCP `adaflow` | Tools para conversar com especialistas, executar agentes, subir documentos, consultar governança e billing ([`@adaflow/mcp`](./packages/mcp/README.md)) |

Credenciais do MCP: o app token configurado no plugin, ou `ADAFLOW_JWT` /
`ADAFLOW_APP_TOKEN` exportados no ambiente (o JWT de usuário tem
precedência). Manifestos em [`.claude-plugin/`](./.claude-plugin); valide
mudanças com `claude plugin validate .`.

## O que tem aqui

| Pasta | Conteúdo |
|---|---|
| [`docs/`](./docs) | [Guia de uso para apps integrados](./docs/INTEGRATED-APPS-GUIDE.md) (SSO, agentes, chat OpenAI-compatible, repositórios de conhecimento), o [roteiro para atualizar um app e migrar para o Router](./docs/MIGRACAO-ROUTER.md), o [contrato da API OpenAI-compatible](./docs/OPENAI-COMPAT.md) e o [padrão Adalink para apps](./docs/PADRAO-APPS.md) |
| [`skills/`](./skills) | Skills de Claude Code prontas para copiar para o repositório do seu app |
| [`packages/sdk`](./packages/sdk) | [`@adaflow/sdk`](./packages/sdk/README.md) — SDK TypeScript com client tipado (SSO, chat, especialistas, agentes, repositórios, billing) |
| [`packages/create-adaflow-app`](./packages/create-adaflow-app) | [`create-adaflow-app`](./packages/create-adaflow-app/README.md) — CLI que cria um app integrado a partir dos templates |
| [`packages/mcp`](./packages/mcp) | [`@adaflow/mcp`](./packages/mcp/README.md) — servidor MCP (stdio) sobre o SDK, usado pelo plugin do Claude Code |
| [`.claude-plugin/`](./.claude-plugin) + [`commands/`](./commands) | Manifesto do plugin `adaflow`, marketplace `adalink` e comandos `/adaflow:*` |
| [`packages/telas`](./packages/telas) | [`@adaflow/telas`](./packages/telas/README.md): design system e protótipo das telas de um app, com Astryx, Hairline, Hallmark e Unslop já montados e conferência automática |
| [`packages/cli`](./packages/cli) | [`@adaflow/cli`](./packages/cli/README.md) — binário `adaflow`; instala e atualiza as skills nos projetos (`adaflow skills add\|update\|list`) |
| [`connect/`](./connect/README.md) | Adaflow Connect: spec OpenAPI pública, guia da [Base44](./connect/base44/README.md) com a Backend Function, [MCP remoto](./connect/mcp/README.md) e [blocos para o v0](./connect/v0/README.md) |
| [`templates/nextjs`](./templates/nextjs) | Modelo Next.js no [padrão Adalink](./docs/PADRAO-APPS.md): sessão só no servidor, RLS por organização, fila de saída com worker, webhook, gates e CI. Criado por [`create-adaflow-app`](#templates) |

## Skills

Cada skill instrui um agente (Claude Code) a implementar uma superfície de
integração no seu app, com passos, snippets e checklist de validação:

| Skill | Integra |
|---|---|
| [`adaflow-sso`](./skills/adaflow-sso/SKILL.md) | Autenticação via SSO handoff do Adaflow (JWT via fragment) |
| [`adaflow-app-access`](./skills/adaflow-app-access/SKILL.md) | App protegido pelo login da Adaflow: token OAuth por app, metadados e 401/403 (`createResourceServer`) |
| [`adaflow-assistants`](./skills/adaflow-assistants/SKILL.md) | Chat com especialistas (`assistant:<uuid>`) — tools MCP, conectores, memória, governança |
| [`adaflow-autonomous-agent`](./skills/adaflow-autonomous-agent/SKILL.md) | Execução de agentes autônomos por id (síncrono + SSE) |
| [`adaflow-router`](./skills/adaflow-router/SKILL.md) | Modelo de IA direto pelo Adalink AI Router, e a migração de quem usava o `/v1/openai` |
| [`adaflow-knowledge-repository`](./skills/adaflow-knowledge-repository/SKILL.md) | Criar repositórios de conhecimento e subir documentos (RAG no chat do Adaflow) |
| [`adaflow-governance`](./skills/adaflow-governance/SKILL.md) | Trilha de auditoria: eventos de negócio + sessão no módulo Governança |
| [`adaflow-base44`](./skills/adaflow-base44/SKILL.md) | App da Base44 via Backend Function `adaflow` e token de app (Adaflow Connect) |
| [`adaflow-v0`](./skills/adaflow-v0/SKILL.md) | App Next.js do v0 com os blocos `adaflow-chat` e `adaflow-agent-runner` (Adaflow Connect) |
| [`adaflow-auditoria-padrao`](./skills/adaflow-auditoria-padrao/SKILL.md) | Audita o app contra o [padrão Adalink](./docs/PADRAO-APPS.md) (integração, IA, segurança, arquitetura, qualidade, testes, operação) e gera o PRD de adequação |

### Instalação das skills no seu projeto

> Usa Claude Code? Prefira o [plugin](#plugin-do-claude-code): ele traz as
> mesmas skills, sempre atualizadas pelo marketplace. A CLI abaixo continua
> sendo o caminho para copiar as skills para dentro do repositório (versionadas
> e customizáveis por projeto) ou para outros agentes.

```bash
# na raiz do repositório do seu app
npx @adaflow/cli skills add

# atualizar depois (o conteúdo vem sempre da main deste repositório):
npx @adaflow/cli skills update
```

A CLI copia as skills para `.claude/skills/` do projeto (ou `~/.claude/skills`
com `--global`) e mantém um manifest para atualizá-las sem sobrescrever
customizações locais — detalhes no [README da CLI](./packages/cli/README.md).
Depois disso, basta pedir ao Claude Code — ex.: "implemente o login via
Adaflow" — e a skill correspondente é usada automaticamente.

> O script `scripts/install-skills.sh` (curl | bash) continua funcionando,
> mas está **deprecated** em favor da CLI.

## Templates

Os templates vivem em `templates/` dentro deste monorepo. O jeito recomendado
de consumir é a CLI [`create-adaflow-app`](./packages/create-adaflow-app/README.md),
que baixa o template, aplica o nome do projeto, ajusta a dependência do
`@adaflow/sdk` e roda `git init`:

```bash
pnpm create adaflow-app meu-app
cd meu-app && pnpm install
pnpm dev:local   # .env, Postgres no Docker, migrações, app e worker
```

Alternativa manual com [`tiged`](https://github.com/tiged/tiged) (sucessor do
degit), que baixa só a subpasta, sem histórico git — mesmo padrão do
`create-next-app --example` e do Turborepo:

```bash
npx tiged Adalink-ai/adalink-integration-kit/templates/nextjs meu-app
cd meu-app && git init && pnpm install
```

## Começando do zero

1. Leia o [guia de apps integrados](./docs/INTEGRATED-APPS-GUIDE.md) — visão
   geral das superfícies e a regra de credenciais (JWT do usuário logado
   preferido; app token só server-to-server).
2. Instale as skills no seu repositório (acima).
3. Implemente na ordem: SSO → superfície de consumo (assistants, agente
   autônomo ou modelo direto pelo Router) → repositórios de conhecimento, se o caso.

## Roadmap

- [x] `packages/sdk` — SDK TypeScript com client tipado (auth, agents, chat, repositories)
- [x] `packages/create-adaflow-app` — CLI de scaffold a partir dos templates
- [x] `templates/nextjs`: modelo Next.js no padrão Adalink (sessão no servidor, Prisma com RLS, fila de saída, gates e CI)
- [x] Publicar `@adaflow/sdk` e `create-adaflow-app` no registry npm (0.1.0, 2026-07-20)
- [x] `packages/cli` — `@adaflow/cli` (binário `adaflow`) com `skills add|update|list`
- [x] Plugin do Claude Code (`adaflow@adalink`) + `packages/mcp` (`@adaflow/mcp`)
- [ ] MCP remoto (HTTP + OAuth/SSO) hospedado, para uso como conector no Claude web/mobile

## Desenvolvimento

Monorepo pnpm workspaces (`packages/*`, `templates/*`). Requer Node 22+ e pnpm 10+.

```bash
pnpm install
pnpm -r typecheck && pnpm -r test && pnpm -r build
```

### Release (Changesets)

Publicação no npm é automatizada via [Changesets](https://github.com/changesets/changesets)
(`.github/workflows/release.yml`):

1. No PR que altera um pacote publicável, rode `pnpm changeset` — escolha o(s)
   pacote(s), o bump (patch/minor/major) e escreva o resumo do changelog. O
   arquivo gerado em `.changeset/` vai junto no PR.
2. Ao entrar na `main`, a action abre/atualiza o PR **"Version Packages"**
   acumulando os bumps pendentes e os CHANGELOGs.
3. **Merge do PR de versão = publish automático** no npm dos pacotes alterados.

PR sem changeset não gera release — mudanças em docs, skills e templates não
precisam de changeset. Mudanças no plugin (`.claude-plugin/`, `commands/`)
também não, mas suba o `version` em `.claude-plugin/plugin.json`: ele fixa a
versão instalada até ser alterado. A CI de PRs (`ci.yml`) roda typecheck + test + build.
