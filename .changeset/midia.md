---
'@adaflow/sdk': minor
---

`client.media`: imagem e vídeo gerados pela Adaflow, no servidor do app e com a sessão da pessoa (escopo novo `media:own-app`). Traz `capabilities`, `uploadReference`, `createImage`, `createVideo`, `get`, `list`, `cancel`, `waitFor` e `download`. As rotas estão na homologação; na produção, só depois da próxima promoção da plataforma.

`AdaflowApiError` ganha `isScopeError` e `retryAfterMs`, e `code` passa a trazer o `errorCode` do gateway (ex.: `MODULE_NOT_ENABLED`, antes `Forbidden`). `Retry-After` em formato de data passa a ser respeitado.
