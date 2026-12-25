# Regras deste repositório

Leia antes de mudar código. O que não está aqui está no código: não presuma recurso que não existe.

## Antes de entregar

1. `pnpm check` passa. Mexeu em banco, fila, webhook ou permissão: `pnpm test:int` também.
2. Nada de `--no-verify`, `eslint-disable` sem motivo escrito nem limite de cobertura reduzido.
3. O corpo da PR segue `.github/pull_request_template.md`, com a saída real dos comandos.

## Onde cada coisa fica

| Preciso de                       | Lugar                                                              |
| -------------------------------- | ------------------------------------------------------------------ |
| Regra de negócio                 | `src/modules/<módulo>/domain`, sem I/O                             |
| Ação de uma pessoa               | `src/modules/<módulo>/application`, um arquivo por caso de uso     |
| Banco ou SDK do Adaflow          | `src/modules/<módulo>/infrastructure`                              |
| Rota                             | `src/app/api/<nome>/route.ts`, com `protectedRoute`                |
| Página                           | `src/app/**/page.tsx`, com `requirePageAccess`                     |
| Componente visual novo do Astryx | reexporte em `src/components/ui/index.ts`                          |
| Permissão                        | `src/kernel/access.ts`                                             |
| Ação auditada                    | `src/kernel/audit.ts`                                              |
| Outra entrega em segundo plano   | `enqueue` na transação e um tratador em `src/worker/relay-deps.ts` |

`src/modules/notes` é o exemplo completo.

## Regras que não se quebram

- **Permissão:** todo caso de uso começa com `authorize(principal, ...)`. O papel do Adaflow nunca vira permissão.
- **Organização:** vem de `principal`, nunca do corpo, da URL ou de header.
- **Banco:** só por `withTenant`. Tabela nova tem `organization_id`, `enable_tenant_rls`, `GRANT` mínimo e chave
  estrangeira que inclui a organização, tudo na própria migração.
- **Escrita:** dado, trilha e fila na mesma transação.
- **Efeito externo:** nunca dentro da transação nem direto na rota. Vai para a fila, e quem recebe descarta repetição
  pelo id da mensagem. A entrega sai sozinha depois da resposta: não crie outro caminho para "ser na hora".
- **Token:** o JWT não vai para resposta, log nem propriedade de componente de cliente.
- **Rota que escreve:** passa por `protectedRoute` ou `publicRoute`, que conferem o header `Origin`.
- **Adaflow fora do ar:** 503 e aviso. Nunca apague a sessão por isso.
- **Log:** id, situação e contagem. Nunca conteúdo, nome, e-mail ou token.
- **Erro:** `AppError` com código de `src/kernel/errors.ts` e mensagem "Expected X, got Y".
- **Controle de tela:** botão, campo e lista vêm de `@/components/ui`. Se faltar um, crie lá, não na tela.
- **Repetição:** antes de escrever, procure o que já existe. Trecho igual em dois lugares vira um só.
- **Sobra:** o que ninguém usa sai na mesma PR.
- **Dependência nova:** versão exata e motivo em `tools/gates/allowed-dependencies.json`.

## Escrita

- Identificador em inglês. Tela, teste, commit e documentação em pt-BR, com acento e sem travessão.
- Comentário só para o porquê que o código não mostra.
- Commit de 10 a 72 caracteres no assunto, sem linha de coautoria.
- Teste ao lado do código, com título em pt-BR. Componente é testado por papel e rótulo. Nenhum teste usa a rede.

## Next.js 16 e Astryx

As duas APIs são mais novas que a maioria dos exemplos. Antes de usar, leia `node_modules/next/dist/docs/` e os tipos
em `node_modules/@astryxdesign/core`. A CSP usa nonce: script embutido sem ele é bloqueado, em `src/proxy.ts`.

Lista, menu e outras camadas suspensas do Astryx funcionam com essa CSP: `LayerStyles`, no layout, entrega o estilo delas
com o nonce. Não troque por controle nativo. No `DateInput`, use `presentation="adaptive-bottom-sheet"`: o seletor nativo
do toque cria um estilo sem nonce.
