---
description: Cria um app integrado ao Adaflow a partir do template NextJS oficial (login no servidor, banco isolado por organização, gates e CI prontos)
argument-hint: <nome-do-app>
allowed-tools: Bash(pnpm create adaflow-app:*), Bash(npx create-adaflow-app:*), Read, Glob
---

Crie um novo app integrado ao Adaflow chamado `$ARGUMENTS` (se vier vazio,
pergunte o nome antes de continuar; use kebab-case).

1. Rode `pnpm create adaflow-app $ARGUMENTS` no diretório atual (sem pnpm:
   `npx create-adaflow-app $ARGUMENTS`). A CLI baixa `templates/nextjs`, aplica
   o nome, fixa a versão do `@adaflow/sdk` e faz `git init`.
2. Leia o `README.md`, o `AGENTS.md` e o `.env.example` do app gerado e diga ao
   usuário o que ainda depende dele: o nome do app (`ADAFLOW_APP_SLUG`) e o id
   da organização no Adaflow. Os segredos locais são criados sozinhos.
3. Termine com os próximos passos: `cd $ARGUMENTS && pnpm install`,
   `pnpm dev:local` (precisa de Docker), `pnpm org:enable` e, para estender a
   integração, `/adaflow:integrate <superfície>`.
