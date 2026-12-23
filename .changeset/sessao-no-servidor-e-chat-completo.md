---
'@adaflow/sdk': minor
---

- `client.chat` aceita PDF e imagem (`pdfPart`, `imagePart`), `responseFormat`, `tools`, `toolChoice`, `parallelToolCalls` e `metadata`; `createObject` devolve o objeto validado pela plataforma. `ChatMessage` virou união por `role`: quem lê `content` como texto precisa tratar as partes e o `null`.
- `createSsoSessionProxy` ganha `serverLogin`, que tira do navegador também o JWT de 15 minutos, e `getJwt(request)` para as rotas do app. `completeServerLogin` conclui o login na página de callback.
- `createJwtVerifier` ganha `authorizedParty` e `requireAuthorizedParty`, que recusam token emitido para outro app.
- `verifyWebhook` confere a assinatura do webhook da organização e devolve o evento tipado.
