# 0004: a fila sai logo depois da resposta

- **Data:** 2026-12-24
- **Situação:** aceita

## Contexto

A fila dependia de um processo contínuo (`pnpm worker`). Hospedagem sem esse processo, como a Vercel, deixava a
auditoria parada. Só uma rotina agendada não resolve: o JWT emprestado vale 15 minutos e venceria antes da entrega.

## Decisão

- Depois de emprestar o JWT, o app entrega a fila da organização com o `after` do Next, quando a resposta já saiu. A
  pessoa não espera, e a ação aparece na Governança em segundos.
- `GET /hooks/deliveries` esvazia a fila de todas as organizações. O agendador da hospedagem chama a cada 15 minutos,
  com `CRON_SECRET`, para repetir o que falhou e para o que nasce sem ninguém no app.
- O `pnpm worker` continua, para quem tem onde rodar. Os três usam `relayDeps`, e a tomada com `SKIP LOCKED` impede
  entrega em dobro.

## Consequências

- Publicar na Vercel não pede segundo serviço, e o banco pode dormir entre um uso e outro.
- Repetição depois de falha espera até 15 minutos onde não há worker.
- Trabalho novo que nasce do relógio (aviso de vencimento, por exemplo) entra na mesma rotina agendada.

## Alternativas descartadas

- **Entregar antes de responder:** a pessoa esperaria o Adaflow, e uma queda dele atrasaria toda escrita.
- **Entregar sem gravar na fila:** o evento se perderia se o processo morresse no meio.
- **Só a rotina agendada:** parte dos eventos perderia o JWT e esperaria a próxima visita da pessoa.
