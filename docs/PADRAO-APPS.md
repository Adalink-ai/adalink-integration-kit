# Padrão Adalink para apps integrados

Os apps da Adalink vão para a equipe de **sustentação**, que dá manutenção em todos eles. Para isso funcionar, todo
app segue o mesmo padrão de integração com a plataforma (Adaflow), de segurança, de arquitetura e de qualidade.

Este documento lista o padrão. O detalhe de cada item (regra, como verificar, como corrigir e onde já está
implementado) fica no catálogo da skill:
[`skills/adaflow-auditoria-padrao/padroes.md`](../skills/adaflow-auditoria-padrao/padroes.md).

O padrão nasceu dos projetos de referência: **Escudo** e **ObraCheck** (a régua completa, com a mesma constituição
`AGENTS.md`), **Rabisco** e **Equilibra**. As regras de integração vêm deste guia
([INTEGRATED-APPS-GUIDE.md](./INTEGRATED-APPS-GUIDE.md)) e do guia da plataforma.

## Auditar o seu app

Com o plugin do kit instalado (`/plugin install adaflow@adalink`), abra o Claude Code na raiz do seu app e rode:

```
/adaflow:audit
```

Sem o plugin, instale só a skill e peça "audite este app contra o padrão Adalink":

```bash
npx @adaflow/cli skills add adaflow-auditoria-padrao
```

A auditoria:

- **Só lê o seu código.** A única escrita é o PRD, em `docs/PRD-ADEQUACAO-PADRAO-ADALINK.md`.
- **Não instala nada**, não corrige nada, não faz commit.
- **Roda lint, typecheck, testes, formatação e gates** só se as dependências já estiverem instaladas, e nunca nada
  que precise de banco ou rede.
- **Não copia segredos.** Se achar um, aponta arquivo e linha.

O PRD traz:

1. Resumo para a sustentação e ficha do app.
2. Conformidade por área, nota de 0 a 5 nos 26 eixos e o status de cada padrão, com evidência `arquivo:linha`.
3. **Requisitos de adequação.** Cada um tem:
   - prioridade (P0 a P3) e esforço;
   - problema, evidência e impacto;
   - **como corrigir, passo a passo, com o arquivo modelo**;
   - critério de aceite verificável.
4. Plano em fases:
   - Fase 0: riscos P0;
   - Fase 1: base de engenharia;
   - Fase 2: integração;
   - Fase 3: arquitetura e testes;
   - Fase 4: operação, documentação e UX.
5. O que já está certo, o que não deu para verificar e achados fora do catálogo.

## Os padrões

Nível **O** = obrigatório; **R** = recomendado. Detalhe de
cada item em [`padroes.md`](../skills/adaflow-auditoria-padrao/padroes.md).

\* Recurso da plataforma em homologação: disponível na homolog; na produção, só depois da promoção do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800). Até chegar a produção, a auditoria cobra o item como P3, com a nota "recurso da plataforma em
homologação"; depois, vale o nível da tabela.

### INT: integração com a plataforma Adalink (Adaflow)

| Id | Padrão | Nível |
|---|---|---|
| INT-01 | Entrada pelo repasse SSO do Adaflow (`/sso/handoff`), sem autenticação paralela incompatível | O |
| INT-02 | JWT validado no servidor pela JWKS (EdDSA, `iss`, expiração); o `aud` é igual ao `iss` em todo token e não diz o app | O |
| INT-03 | `sso_code` trocado no servidor (`POST /v1/auth/partner/handoff/exchange`) | O |
| INT-04 | Sessão de 7 dias só no backend (`createSsoSessionProxy`, de preferência com `serverLogin`, que tira do navegador também o JWT de 15 minutos); nada de sessão ou credencial em `localStorage` ou `NEXT_PUBLIC_*` | O |
| INT-05 | Fragmento limpo com `replaceState`, estado anti-CSRF em cookie `httpOnly` curto, sem `/sso/finish` | O |
| INT-06 | App em `*.adalink.app` ou `*.adalink.ai` com HTTPS; hosts de retorno em `ADAFLOW_SSO_REDIRECT_HOSTS` | O |
| INT-07 | Identidade não concede permissão: o papel do Adaflow não vira permissão no app | O |
| INT-08 | Organização sai do token verificado, nunca do corpo do pedido; membro removido não volta pelo SSO | O |
| INT-09 | Só rotas cobertas pelos escopos da credencial usada (tabela do guia da plataforma); escopo novo por PR | O |
| INT-10 | Credencial do app (`ADAFLOW_APP_TOKEN`) só no servidor; prefira o JWT da pessoa | O |
| INT-11 | Auditoria, governança, compliance e DLP enviadas ao Adaflow pela outbox (`audit.ingest`, `recordAppAccess`) | O |
| INT-12 | `@adaflow/sdk` 0.10 ou mais novo obrigatório, com versão fixada | O |
| INT-13 | Variáveis com prefixo `ADAFLOW_` (`ADAFLOW_URL`, `ADAFLOW_GATEWAY_URL`, `ADAFLOW_JWKS_URL`, `ADAFLOW_JWT_ISSUER`, `ADAFLOW_APP_SLUG`, `ADAFLOW_APP_TOKEN`, `ADAFLOW_SSO_REDIRECT_HOSTS`, `ADAFLOW_SESSION_SECRET`…; as do Router são `ADALINK_ROUTER_API_KEY` e `ADALINK_ROUTER_BASE_URL`) | O |
| INT-14 | Recusar o JWT com `azp` diferente da origem do app (`authorizedParty` do `createJwtVerifier`); aceitar sem `azp` até a claim estar ligada há mais de 7 dias | O\* |
| INT-15 | Webhook da organização (`organization.member.removed` e `organization.member.role.changed`) com HMAC conferido (`verifyWebhook`), idempotência pelo `id` e sessão local encerrada na saída | O\* |

### IA

| Id | Padrão | Nível |
|---|---|---|
| IA-01 | Nunca chamar provedor de modelo direto (sem SDK nem URL de OpenAI, Anthropic, Google etc.) | O |
| IA-02 | Modelo direto pelo Adalink AI Router (`@adaflow/router-sdk`), com o login da pessoa em `userToken` quando há login; especialista pelo `/v1/openai` (`assistant:<uuid>`); ferramentas do app como servidor MCP de um especialista, que aceita argumento mascarado pelo DLP\*; motor direto no Vercel AI Gateway só opcional, por organização | O |
| IA-03 | Um motor por pedido, escolhido por organização na configuração do app, sem troca silenciosa | O |
| IA-04 | Conteúdo externo cercado como dado; IA sugere, regras e pessoas decidem; resultado com origem e confiança | O |
| IA-05 | Interruptor (`AI_ENABLED`), orçamento e runbook para desligar a IA | O |
| IA-06 | Testes de IA com modelo roteirizado e dataset sintético | R |
| IA-07 | Recursos nativos no lugar de contornos: no Router, `tools` do app, PDF e imagem; no `/v1/openai`\*, aprovação e JSON numa chamada AG-UI e `assistant:<externalId>` | R |

### SEG: segurança e dados

| Id | Padrão | Nível |
|---|---|---|
| SEG-01 | Segredo só no ambiente; `.env` fora do git; gate de segredos no hook e no CI | O |
| SEG-02 | Isolamento por organização em toda leitura e escrita (RLS forçada ou camada única com filtro) | O |
| SEG-03 | Proteção SSRF para URL vinda de pessoa, conteúdo ou conector | O |
| SEG-04 | Segredo de terceiro com criptografia envelope e chave por organização | O |
| SEG-05 | Dependências com versão exata, lista permitida com motivo e `pnpm audit` no CI | O |
| SEG-06 | Actions fixadas por SHA e imagens Docker por digest | O |
| SEG-07 | SQL só parametrizado (atenção: `::text::jsonb` no postgres.js) | O |
| SEG-08 | Log sem conteúdo, token, senha, cookie, CPF, foto ou prompt | O |
| SEG-09 | Cabeçalhos de segurança na web (CSP, HSTS, `frame-ancestors 'none'`…) | O |
| SEG-10 | Privacidade e LGPD documentadas quando há dado pessoal sensível | R |

### ARQ: arquitetura

| Id | Padrão | Nível |
|---|---|---|
| ARQ-01 | Camadas `domain/`, `application/` (portas) e `infrastructure/`; domínio sem I/O | O |
| ARQ-02 | Um caso de uso por arquivo, com a autorização dentro dele | O |
| ARQ-03 | Módulos não se importam; conversam por eventos ou por registro | R |
| ARQ-04 | Contratos zod compartilhados e cliente tipado (SDK do OpenAPI) | O |
| ARQ-05 | Toda escrita auditada na mesma transação, em trilha imutável | O |
| ARQ-06 | Efeito colateral pela outbox, entregue logo depois da resposta e repetido por worker ou rotina agendada, com dead-letter consultável | O |
| ARQ-07 | Ambiente validado por schema na subida | O |
| ARQ-08 | Erros tipados com código estável e mensagem "Expected X, got Y"; `catch` loga ou relança | O |
| ARQ-09 | Ids UUID v7 gerados na aplicação | R |

### QUA: qualidade de código

| Id | Padrão | Nível |
|---|---|---|
| QUA-01 | TypeScript estrito; sem `any`, sem `!` fora de teste, sem `as` para calar tipo, sem `@ts-ignore` | O |
| QUA-02 | Lint com tipos; complexidade ≤ 14; função ≤ 60/100 linhas; arquivo ≤ 300 linhas | O |
| QUA-03 | Prettier único (120 colunas, aspas duplas, `trailingComma: all`, LF) | O |
| QUA-04 | Catraca: `any`, `!`, `as` e supressões não crescem | R |
| QUA-05 | Supressão de lint só com regra e motivo | O |
| QUA-06 | Responsabilidade única por arquivo | O |
| QUA-07 | Comentário explica o porquê; `TODO(área): motivo` | R |
| QUA-08 | Sem código repetido nem código sem uso | O |

### TST: testes

| Id | Padrão | Nível |
|---|---|---|
| TST-01 | Cobertura imposta: 100% em domínio e aplicação, 80% no resto, 90% na web | O |
| TST-02 | Teste de autorização negativa e de isolamento entre organizações (e entre escopos menores) em todo caso de uso | O |
| TST-03 | Integração com Postgres real (migrações e RLS) em banco `_test` | O |
| TST-04 | Testes ao lado do código, títulos únicos em pt-BR, acessibilidade por papéis | R |
| TST-05 | e2e dos fluxos principais ou roteiro de verificação registrado | R |

### OPS: operação e sustentação

| Id | Padrão | Nível |
|---|---|---|
| OPS-01 | Um comando sobe tudo localmente (`pnpm dev:local`) com carga sintética idempotente | O |
| OPS-02 | Node 22 e pnpm 10, com `save-exact` e `engine-strict` | O |
| OPS-03 | Logs estruturados (pino), Sentry, OpenTelemetry e `/health` | O |
| OPS-04 | Migrações versionadas, aplicadas por comando, reversíveis quando viável | O |
| OPS-05 | Feature flags para recurso novo ou arriscado | R |
| OPS-06 | Runbooks: desligar IA, fila e dead-letter, backup, rotação de segredos, SLOs, primeiro deploy | O |
| OPS-07 | `.env.example` completo e matriz de variáveis por app e ambiente | O |

### PRO: processo

| Id | Padrão | Nível |
|---|---|---|
| PRO-01 | Commit no imperativo em pt-BR, 10 a 72 caracteres, sem `Co-authored-by` | O |
| PRO-02 | Hooks: pre-commit rápido (formatação, lint e gates) e pre-push com o que o CI roda | O |
| PRO-03 | CI com tudo o que roda local, `contents: read`, `persist-credentials: false` e Dependabot | O |
| PRO-04 | Template de PR com Problema, O que muda, Como testar, Risco e checklist dos 26 eixos | O |
| PRO-05 | `pnpm check` roda tudo o que o CI roda | O |

### DOC: documentação

| Id | Padrão | Nível |
|---|---|---|
| DOC-01 | README padronizado (Por que, Recursos, Rodar localmente, Arquitetura, Configuração, Deploy…) | O |
| DOC-02 | `AGENTS.md` (constituição do código) e `CLAUDE.md` | O |
| DOC-03 | `docs/adr/` com template e um ADR por decisão | O |
| DOC-04 | Relatório dos 26 eixos com nota baseada em comando | R |
| DOC-05 | `docs/ESTADO-ATUAL.md` para troca de turno | R |

### UX: interface

| Id | Padrão | Nível |
|---|---|---|
| UX-01 | Identificadores em inglês; interface, docs e testes em pt-BR com acento | O |
| UX-02 | WCAG 2.2 AA: status não só por cor, alvo de 44 px, foco visível, labels | O |
| UX-03 | Estados carregando, vazio, erro (com o código para o suporte) e offline quando houver campo | O |
| UX-04 | Design system por tokens e paridade com o canvas de telas | R |
| UX-06 | Botão, campo e lista saem do design system; nenhum feito à mão na tela | O |
| UX-05 | Erro sem stack, URL interna, SQL ou id interno (só o código para o suporte); cota esgotada é aviso | O |

## O que o modelo já entrega

O app criado com `pnpm create adaflow-app` ([`templates/nextjs`](../templates/nextjs)) nasce com a base pronta. A
auditoria continua valendo: o que cresce depois é responsabilidade do app.

| Área | Já vem no modelo | Fica com o app |
|---|---|---|
| INT | INT-01 a INT-08 e INT-11 a INT-15 | INT-09 e INT-10, conforme as rotas e credenciais que usar; `startSessionTracking` (INT-11) |
| IA | Nada: o README mostra a chamada a um especialista | Todos os itens, se o app usar IA |
| SEG | SEG-01, SEG-02 e SEG-04 a SEG-09 | SEG-03, ao abrir URL vinda de fora; SEG-10 |
| ARQ | Todos, menos o cliente gerado do OpenAPI (ARQ-04) | Contratos publicados, se houver outro consumidor |
| QUA | Todos, menos QUA-04 | Catraca (QUA-04) |
| TST | TST-01 a TST-04 | e2e dos fluxos principais (TST-05) |
| OPS | OPS-02, OPS-04, OPS-07; OPS-01 sem carga de exemplo; OPS-03 com log e saúde | Sentry e OpenTelemetry, feature flags, cópia de segurança e SLOs |
| PRO | Todos | |
| DOC | DOC-01 a DOC-03 | DOC-04 e DOC-05 |
| UX | UX-01 a UX-03 e UX-05 nas telas do modelo | As telas do app e a identidade (UX-04) |

## Os 26 eixos de qualidade

A nota de 0 a 5 por eixo vem da constituição do Escudo. Os eixos 1, 9, 17 e 19 têm peso 2.

1. Arquitetura (peso 2)
2. Clean Code
3. SOLID
4. SRP
5. Logs e observabilidade
6. Testes
7. Usabilidade e acessibilidade
8. Performance
9. Segurança (peso 2)
10. Privacidade e LGPD
11. Banco e dados
12. API e contratos
13. IA e agente
14. Resiliência e operação
15. Front-end
16. DX e CI
17. Aderência ao pedido (peso 2)
18. Paridade com as telas
19. Correção e lógica (peso 2)
20. Tipagem e TypeScript
21. Prontidão para produção
22. Documentação e decisões
23. Filas, eventos e consistência
24. Constituição do repositório
25. Rastreabilidade de commit e PR
26. Verificação funcional

## Decisões de 18/12/2026

| Tema | Decisão |
|---|---|
| Caminho da IA | Pelo Adaflow: `/v1/openai`, com ferramentas do app por especialista e MCP; motor direto no Vercel AI Gateway só como opcional por organização |
| Nomes das variáveis | Prefixo `ADAFLOW_` (INT-13) |
| `@adaflow/sdk` | Obrigatório, 0.10 ou mais novo |
| Motor e especialista | Escolha por organização na configuração do app; no ambiente só `AI_ENABLED`, `ADAFLOW_SPECIALIST_ID` e `AI_GATEWAY_API_KEY` |
| Tamanho de arquivo | 300 linhas |
| Auditoria, DLP, compliance e governança | Tudo vai ao Adaflow |

Mudou em 29/12/2026: modelo direto passa pelo Adalink AI Router (`@adaflow/router-sdk`), e o `/v1/openai` fica para especialistas (IA-02). A primeira linha da tabela acima vale só para especialistas.

## Onde os projetos de referência estão hoje

Retrato do levantamento de 18/12/2026, para orientar quem for adequar cada um.

- **Escudo e ObraCheck:** seguem a régua completa (camadas, gates, catraca, hooks, CI, RLS, SSRF, envelope por
  organização).
  - Ambos divergem do kit por não usarem o `@adaflow/sdk`.
  - O Escudo não troca o `sso_code` e usa app token na IA.
  - O ObraCheck tem o módulo do Adaflow pronto, mas ainda não ligado ao ambiente.
- **Rabisco:**
  - Usa o SDK, troca o código no servidor e cobre o MCP.
  - Diverge em: papel do Adaflow virando permissão (INT-07), sem SSRF (SEG-03), chave de cifra única (SEG-04),
    versões com `^` (SEG-05), actions por tag (SEG-06), Prettier com aspas simples (QUA-03) e cobertura só na lib
    (TST-01).
- **Equilibra:**
  - É o mais próximo do kit na integração (SDK, troca, `recordAppAccess`, papel local).
  - Diverge em: npm e Next 15 (OPS-02), sem CI nem hooks (PRO-02, PRO-03), `Co-authored-by` nos commits (PRO-01),
    sem SSRF, chave de cifra única, versões com `^` e dependência baixada de URL.
- **integration-kit:** em 18/12/2026, o `@adaflow/sdk` 0.9 passou a guardar a sessão de 7 dias no backend do app
  (`backendSession` e `createSsoSessionProxy`), e o contrato do `/v1/openai` foi sincronizado com a plataforma.
  Depois, o kit passou a documentar as evoluções do PR [Adalink-ai/adalink-platform#3800](https://github.com/Adalink-ai/adalink-platform/pull/3800) (ferramentas do app, PDF, imagem por URL,
  `assistant:<slug>`, DLP nas ferramentas MCP, `azp`, webhook de membro e CORS de `*.adalink.app`), que entraram no
  padrão como INT-14, INT-15 e IA-07.

## Manter este padrão

- **Regra nova ou alterada:** por PR neste kit.
  1. Muda primeiro o `padroes.md` (id, nível, verificar, corrigir, referência).
  2. Depois a tabela deste documento.
  3. Depois a tabela de eixos da `SKILL.md`, se o item entrar num eixo.
- **Ids:** nunca reaproveite um id. Item retirado fica marcado como "retirado em AAAA-MM-DD".
- **Decisão pendente resolvida:** troque o nível de D para O ou R e registre a data.
