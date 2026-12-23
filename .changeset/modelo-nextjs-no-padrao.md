---
'create-adaflow-app': minor
---

O app gerado sai com a versão exata do `@adaflow/sdk`, sem `^`, e nunca com uma anterior à 0.10.0, que o modelo exige. O modelo Next.js foi refeito no padrão de apps: sessão só no servidor, isolamento entre organizações com RLS, fila de saída com worker, webhook da organização, gates e CI próprios. Os próximos passos passam a usar `pnpm dev:local`.
