---
'@adaflow/sdk': minor
---

`documents.presign` aceita `skipIndexing`, e `documents.upload` o envia nos dois passos. Com ele e sem `spaceId`, a plataforma guarda também HEIC, HEIF, AAC e IFC, que ela não lê. Plataforma sem esse suporte ignora o campo e segue recusando esses tipos com 415.
