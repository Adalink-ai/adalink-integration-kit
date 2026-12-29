---
'@adaflow/sdk': minor
---

`client.voice.transcribe`: transforma áudio curto em texto, com a sessão da pessoa (escopo novo `voice:dictation`). Depende de a plataforma liberar o escopo na sessão `sso-app`; até lá a chamada responde `403 SCOPE_REQUIRED`.
