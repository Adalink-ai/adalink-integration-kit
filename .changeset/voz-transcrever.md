---
'@adaflow/sdk': minor
---

`client.voice.transcribe`: transforma áudio curto em texto, com a sessão da pessoa (escopo novo `voice:dictation`). A plataforma liberou o escopo na sessão `sso-app` em homologação; onde ele ainda não existe, a chamada responde `403 SCOPE_REQUIRED`.
