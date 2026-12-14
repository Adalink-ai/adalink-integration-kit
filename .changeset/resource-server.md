---
"@adaflow/sdk": minor
---

`createResourceServer`: o app vira recurso protegido pelo login da Adaflow. Publica os metadados RFC 9728 (`metadata()`, `metadataResponse()`, `metadataPath`) e confere o token de acesso emitido para o app em cada requisição (`verify(request, { scopes })`): assinatura, emissor, validade, audiência igual à URL do recurso e escopos. A recusa já vem como resposta pronta, no formato que os clientes MCP entendem: 401 com `WWW-Authenticate: Bearer resource_metadata="..."`, 403 `insufficient_scope` e 503 quando o JWKS não responde. A identidade traz `sub`, `organizationId`, `scopes` e `clientId`. Sem dependência nova e sem mudança no que já existia.
