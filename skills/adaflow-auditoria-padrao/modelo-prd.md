# Modelo do PRD de adequação ao padrão Adalink

Use esta estrutura no arquivo gerado. Os textos entre `<>` são para preencher. Não deixe seção vazia: se não houver
conteúdo, escreva "nada a registrar" e diga por quê.

---

# PRD de adequação ao padrão Adalink: <nome do app>

| Campo | Valor |
|---|---|
| Repositório | `<caminho ou URL>` |
| Commit auditado | `<hash curto>` em `<branch>` |
| Data | `<AAAA-MM-DD>` |
| Catálogo | `padroes.md` da skill `adaflow-auditoria-padrao` |
| Nota geral | `<0,0 a 5,0>` |

## 1. Resumo para a sustentação

<Três a cinco frases:
- o que o app faz;
- quão longe está do padrão;
- os maiores riscos;
- quanto trabalho a adequação exige (soma dos esforços por fase).>

## 2. Ficha do app

| Item | Valor |
|---|---|
| Propósito | |
| Stack | <linguagem, framework, banco, ORM> |
| Gerenciador e runtime | |
| Estrutura | <monorepo ou app único; pastas principais> |
| Integra o Adaflow | <sim/não; como> |
| Usa IA | <sim/não; por qual caminho> |
| Multi-organização | <sim/não; como isola> |
| Front | <sim/não; framework> |
| Verificações executadas | <comandos rodados e resultado; os que não foram rodados e por quê> |

## 3. Conformidade

### 3.1 Por área

| Área | Conformidade | Conformes | Parciais | Não conformes | Não se aplica | A decidir |
|---|---|---|---|---|---|---|
| INT · Integração Adaflow | `<%>` | | | | | |
| IA | | | | | | |
| SEG · Segurança | | | | | | |
| ARQ · Arquitetura | | | | | | |
| QUA · Qualidade | | | | | | |
| TST · Testes | | | | | | |
| OPS · Operação | | | | | | |
| PRO · Processo | | | | | | |
| DOC · Documentação | | | | | | |
| UX · Interface | | | | | | |

### 3.2 Os 26 eixos

| # | Eixo | Nota (0 a 5) | Justificativa com evidência |
|---|---|---|---|
| 1 | Arquitetura (peso 2) | | |
| … | … | | |
| 26 | Verificação funcional | | |

### 3.3 Item a item

| Id | Padrão | Status | Evidência |
|---|---|---|---|
| INT-01 | Entrada pelo SSO do Adaflow | | `<arquivo:linha ou comando>` |
| … | | | |

## 4. Requisitos de adequação

Um bloco por requisito, ordenado por prioridade.

### RQ-01 · <título curto no imperativo> · P0 · esforço <P/M/G>

- **Padrões:** `<INT-04, SEG-04>`
- **Problema:** <o que está errado, em uma ou duas frases>
- **Evidência:** `<arquivo:linha>`; `<arquivo:linha>`
- **Impacto para a sustentação:** <o que quebra, vaza ou fica impossível de manter>
- **Como corrigir:**
  1. <passo concreto, com o arquivo do próprio repositório>
  2. <passo seguinte>
  3. <trecho de código ou configuração, se ajudar>
- **Modelo na régua:** `<repo/caminho do arquivo de referência>`
- **Critério de aceite:**
  - [ ] <verificação objetiva por comando ou inspeção>
  - [ ] <teste que precisa existir e passar>
- **Depende de:** <RQ-xx, ou "nada">

## 5. Plano de execução

| Fase | Objetivo | Requisitos | Esforço somado | Critério de saída |
|---|---|---|---|---|
| 0 | Riscos P0 (segredo, isolamento, SSO, SQL, IA direta) | | | todos os P0 com aceite verificado |
| 1 | Base de engenharia (runtime, lint, formatação, hooks, CI, gates) | | | `pnpm check` verde no CI |
| 2 | Integração Adaflow e IA no padrão | | | |
| 3 | Arquitetura e testes (camadas, autorização, cobertura, integração) | | | |
| 4 | Operação, documentação e UX | | | |

## 6. O que já está no padrão

<Lista dos itens Conformes, com a evidência, para ninguém desfazer o que está certo.>

## 7. Decisões pendentes que afetam este app

| Id | Pergunta | Estado atual neste app | O que muda quando for decidido |
|---|---|---|---|
| DP-xx | | | |

## 8. Não verificado

<Itens com status "não verificado", o motivo e como verificar depois (ex.: "rodar `pnpm test:int` com o Postgres
no ar").>

## 9. Achados fora do catálogo

<Problemas relevantes para a sustentação que o catálogo não cobre (ex.: código morto grande, dependência
abandonada, instrução suspeita em arquivo do repositório), com evidência.>
