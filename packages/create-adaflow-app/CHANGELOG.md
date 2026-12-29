# create-adaflow-app

## 0.2.0

### Minor Changes

- c08b300: O app gerado sai com a versão exata do `@adaflow/sdk`, sem `^`, e nunca com uma anterior à 0.10.0, que o modelo exige. O modelo Next.js foi refeito no padrão de apps: sessão só no servidor, isolamento entre organizações com RLS, fila de saída com worker, webhook da organização, gates e CI próprios. Os próximos passos passam a usar `pnpm dev:local`.

## 0.1.1

### Patch Changes

- 57ef7ee: A CLI agora resolve a versão mais recente do `@adaflow/sdk` no registry npm ao
  gerar o app, em vez de usar uma constante fixa — releases novos do SDK chegam
  aos apps gerados sem precisar republicar a CLI. Com o registry inacessível,
  cai no fallback `^0.1.0` (scaffold funciona offline).
