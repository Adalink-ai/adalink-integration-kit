# 0002: a auditoria sai com o JWT de quem fez a ação

- **Data:** 2026-12-22
- **Situação:** aceita

## Contexto

O Adaflow tira o autor do evento da credencial, nunca do corpo. Com a credencial do app, toda ação apareceria como
feita pelo app. O worker roda depois do pedido e não tem a sessão de ninguém.

## Decisão

- Depois de cada escrita, no login e ao abrir uma página, o app guarda o JWT de 15 minutos da pessoa, cifrado com chave
  da organização.
- O worker só toma a mensagem se houver JWT válido **da mesma pessoa** que fez a ação.
- Vencido, o evento espera a próxima visita. Depois de 7 dias, prazo do Adaflow, vira `DEAD`.
- Credencial vencida é apagada pelo worker; a de quem saiu da organização, pelo webhook.

## Consequências

- O autor na Governança está sempre certo.
- O evento de quem não volta pode não chegar ao Adaflow. A trilha local (`audit_log`) tem todos.
- Existe um JWT de curta duração no banco, cifrado, por até 15 minutos.

## Alternativas descartadas

- **Entregar dentro do pedido:** perderia o evento se o Adaflow estivesse fora do ar.
- **Credencial do app:** troca o autor.
