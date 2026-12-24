# Operação

## Primeiro deploy

1. No servidor de banco, com um administrador, rode `prisma/bootstrap.sql` com **senhas novas** e só o banco do
   ambiente. O usuário `app_runtime` não pode ter `BYPASSRLS` nem ser dono das tabelas.
2. Preencha as variáveis de `.env.example`. `DATABASE_MIGRATION_URL` só existe no passo de migração.
3. Rode `pnpm db:migrate`, suba `pnpm start` e `pnpm worker` (na Vercel, `CRON_SECRET` no lugar do worker), e espere `GET /health/ready` responder 200.
4. O endereço do app precisa estar em `*.adalink.app` ou `*.adalink.ai`, que o login do Adaflow aceita.
5. No Adaflow, cadastre o webhook da organização com o endereço `https://<app>/hooks/adaflow/<id da organização>` e os
   eventos `organization.member.removed` e `organization.member.role.changed`.
6. Habilite a organização com o segredo que o Adaflow mostrou. Ele entra por variável, não pelo comando:

   ```bash
   read -rs WEBHOOK_SECRET && export WEBHOOK_SECRET
   pnpm org:enable --id <uuid> --name "Empresa" --admin pessoa@empresa.com
   ```

## A auditoria não chega ao Adaflow

1. A entrega está rodando? Procure `outbox.settled` no log. Sem ele, procure `worker.started` (servidor próprio) ou
   `deliveries.round_finished` (rotina agendada). Rotina com 401 é `CRON_SECRET` ausente ou diferente.
2. `pnpm outbox list <organização>` mostra as mensagens `DEAD` e o motivo:

   | Motivo                                          | O que fazer                                                                                         |
   | ----------------------------------------------- | --------------------------------------------------------------------------------------------------- |
   | `expired`                                       | Passou de 7 dias ou de 12 tentativas. Com mais de 7 dias, o Adaflow recusa: fica só na trilha local |
   | `http_403`                                      | A pessoa ou a organização não pode enviar auditoria. Resolva no Adaflow e devolva à fila            |
   | `http_400`, `event_rejected`, `invalid_payload` | Erro no app. Corrija e devolva à fila                                                               |

3. `pnpm outbox retry <organização> <id>` devolve à fila. A repetição é segura: o Adaflow descarta id já recebido.

Mensagem `PENDING` sem tentativa não é defeito: espera a pessoa abrir o app de novo ([ADR 0002](../adr/0002-auditoria-com-jwt-emprestado.md)).

## Trocar segredos

| Segredo                  | Efeito da troca                                                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ADAFLOW_SESSION_SECRET` | Todas as pessoas entram de novo                                                                                                                            |
| Senha do banco           | Troque no banco e no ambiente, e reinicie os dois processos                                                                                                |
| Segredo do webhook       | Rode `pnpm org:enable` de novo, com `WEBHOOK_SECRET` novo                                                                                                  |
| `DATA_ENCRYPTION_KEY`    | O que está cifrado deixa de abrir. Rode `pnpm org:enable` com o segredo do webhook em cada organização. A credencial de entrega se refaz na próxima visita |

## Voltar atrás

As migrações só andam para a frente. Faça mudança de banco em duas entregas: primeiro a que o código atual aceita,
depois a que remove o antigo. Assim a versão anterior do app continua funcionando.

O modelo não configura cópia de segurança: use a do seu servidor de banco e teste a restauração.
