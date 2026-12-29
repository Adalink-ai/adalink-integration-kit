---
name: adaflow-generic-chat
description: Substituída pela skill adaflow-router. Existe só para projetos que já a tinham instalada. Para chamar um modelo de IA sem especialista, use adaflow-router.
allowed-tools: Read
---

# Substituída por `adaflow-router`

A chamada direta a modelo saiu do `/v1/openai` e do `client.chat` do `@adaflow/sdk`.
Agora ela passa pelo Adalink AI Router, com o `@adaflow/router-sdk`.

- Use a skill `adaflow-router`. Se ela não estiver no projeto:
  `npx @adaflow/cli skills add adaflow-router`.
- Para conversar com um especialista (`assistant:<uuid>`), nada mudou: use
  `adaflow-assistants`.
