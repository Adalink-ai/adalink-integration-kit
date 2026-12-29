# 0001: sessão no servidor, com o vínculo conferido no banco

- **Data:** 2026-12-22
- **Situação:** aceita

## Contexto

O padrão pede sessão só no servidor (INT-04) e acesso encerrado quando a pessoa sai da organização (INT-15). O cookie
do SDK é selado e não tem lista de sessões, então não dá para apagar a sessão de alguém.

## Decisão

- O SDK guarda a sessão de 7 dias no cookie `httpOnly` e o JWT na memória do servidor.
- Todo pedido confere no banco se o vínculo da pessoa está ativo. O webhook só muda esse estado.
- Entrar de novo não reabre vínculo encerrado. Quem administra usa `pnpm member:set`.

## Consequências

- O acesso acaba no pedido seguinte ao webhook, ao custo de uma leitura por chave a cada pedido.
- Se o webhook não chegar, vale o que o Adaflow disser na próxima renovação do JWT, em até 15 minutos.

## Alternativas descartadas

- **Tabela de sessões:** exigiria a mesma leitura por pedido, mais uma escrita por login e limpeza.
