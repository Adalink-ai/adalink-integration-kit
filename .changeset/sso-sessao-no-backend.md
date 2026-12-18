---
'@adaflow/sdk': minor
---

Sessão SSO no backend do app: `createSsoSession` ganha `backendSession: true`, e o novo `createSsoSessionProxy` guarda a sessão de 7 dias num cookie `httpOnly` cifrado, em vez de no `sessionStorage`, como o guia da plataforma exige. Sem a opção, o comportamento da 0.8 continua igual.
