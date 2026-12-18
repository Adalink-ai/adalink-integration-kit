---
description: Audita o app atual contra o padrão Adalink (integração Adaflow, IA, segurança, arquitetura, qualidade, testes, operação) e gera o PRD de adequação
argument-hint: [caminho do PRD, padrão docs/PRD-ADEQUACAO-PADRAO-ADALINK.md]
---

Use a skill `adaflow-auditoria-padrao` deste plugin para auditar o repositório
atual. Siga a skill à risca: só leitura no app, nenhuma correção, nenhum
commit, e a única escrita é o PRD.

Se `$ARGUMENTS` trouxer um caminho, grave o PRD nele; senão, em
`docs/PRD-ADEQUACAO-PADRAO-ADALINK.md`.

Ao terminar, responda com a nota geral, a conformidade por área, os P0 e o
caminho do PRD. Não comece as correções sem a pessoa pedir.
