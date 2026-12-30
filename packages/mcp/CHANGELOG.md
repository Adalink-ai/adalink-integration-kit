# @adaflow/mcp

## 0.2.5

### Patch Changes

- Updated dependencies [4fc2f21]
  - @adaflow/sdk@0.14.0

## 0.2.4

### Patch Changes

- Updated dependencies [4848399]
- Updated dependencies [b522a19]
- Updated dependencies [0799b20]
  - @adaflow/sdk@0.13.0

## 0.2.3

### Patch Changes

- Updated dependencies [42345bc]
  - @adaflow/sdk@0.12.0

## 0.2.2

### Patch Changes

- Updated dependencies [b6cfddb]
  - @adaflow/sdk@0.11.0

## 0.2.1

### Patch Changes

- Updated dependencies [e6c90b3]
  - @adaflow/sdk@0.10.0

## 0.2.0

### Minor Changes

- ae54216: Servidor MCP remoto (Streamable HTTP, sem sessão) em `@adaflow/mcp/remote`, para clientes que só aceitam URL, como o v0 e a Base44. Cada requisição traz a credencial: token de app em `x-ada-token` ou `Authorization: Bearer ada_...`, ou o JWT do usuário em `Authorization: Bearer`. No modo remoto, `upload_document` fica de fora, porque leria arquivos do servidor.

### Patch Changes

- Updated dependencies [254bb85]
  - @adaflow/sdk@0.9.0

## 0.1.3

### Patch Changes

- Updated dependencies [3c52c84]
  - @adaflow/sdk@0.8.0

## 0.1.2

### Patch Changes

- Updated dependencies [3d8790e]
- Updated dependencies [1793c4b]
  - @adaflow/sdk@0.7.0

## 0.1.1

### Patch Changes

- Updated dependencies [24f244a]
  - @adaflow/sdk@0.6.0

## 0.1.0

### Minor Changes

- f2a31f0: Primeira versão do servidor MCP do Adaflow: tools para especialistas, chat OpenAI-compatible, agentes autônomos, repositórios de conhecimento (com upload de arquivo local), governança e billing, sobre o `@adaflow/sdk`. Usado pelo plugin `adaflow` do Claude Code.
