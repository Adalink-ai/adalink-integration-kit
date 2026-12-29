# Atualizar um app: Adaflow SDK e AI Router

Roteiro para passar em cada app de cliente. Dá para fazer em partes: o código antigo
continua funcionando.

| Uso no app | SDK |
|---|---|
| Login, especialistas (`assistant:<uuid>`), agentes, documentos e auditoria | `@adaflow/sdk` |
| Modelo direto: classificar, extrair, resumir, PDF, imagem e embeddings | `@adaflow/router-sdk` |

## 1. SDK e login

1. Atualize o `@adaflow/sdk` para a última versão, com número exato. Rode o typecheck: a
   0.10 mudou o tipo `ChatMessage`.
2. Configure o login de 7 dias no servidor: `createSsoSession` com `backendSession: true`
   e `createSsoSessionProxy`. Não é automático ao atualizar. Passo a passo na
   [seção 1 do guia](./INTEGRATED-APPS-GUIDE.md).
3. Teste: entre, espere mais de 15 minutos e confirme que o app segue logado.

## 2. Escolha a chave do Router

| | Aplicativo da Adalink | Aplicação da organização |
|---|---|---|
| **Quando** | App com login pelo Adaflow (**padrão**) | Rotina sem pessoa logada, ou app de uma organização só |
| **Quem cria** | Superadmin da Adalink | Criador ou Administrador da organização |
| **Onde** | Console, Central, Aplicativos | Console, Aplicações |
| **Chaves** | Uma para todas as organizações liberadas | Uma por organização |
| **Quem paga** | A organização de quem está logado. Sem login, a dona do app | A organização da chave |
| **Sabe qual pessoa usou** | Sim | Não |

O console fica em https://console.adalink.app.

### Aplicativo da Adalink

1. Peça o cadastro a um superadmin, com: nome, endereço do app, responsável, organização
   dona e organizações que podem usar.
2. Em "Quem pode usar", prefira a lista de organizações.
3. Gere a chave. Gerar outra revoga a atual: combine a troca antes.

### Aplicação da organização

1. Entre com uma conta Criador ou Administrador **daquela** organização. Prefira uma conta
   de serviço com papel Criador a uma conta pessoal, com uma caixa de e-mail que a equipe
   acesse.
2. Confirme que a organização tem um centro de custo. Ele é obrigatório.
3. Em Aplicações, crie a aplicação e, se fizer sentido, um orçamento mensal.
4. Gere a chave. **A validade já vem em 90 dias**: escolha com cuidado e anote quem renova.

Nos dois casos, a chave aparece uma vez só.

## 3. Configure o app

Só no servidor. Nunca em `NEXT_PUBLIC_*`, no git ou no chat.

| Variável | Produção | Homologação |
|---|---|---|
| `ADALINK_ROUTER_API_KEY` | Chave de produção | Chave criada na homologação |
| `ADALINK_ROUTER_BASE_URL` | Vazio | `https://adalink-api-gateway.onrender.com` |

## 4. Troque as chamadas

Com o Claude Code, peça para usar a skill `adaflow-router`. Ela traz a tabela de troca.

```ts
import { createRouter } from '@adaflow/router-sdk';

const router = createRouter();

const answer = await router.chat.completions.create(
  { model: 'adalink/auto', messages },
  { userToken: session.token }, // só com a chave de Aplicativo da Adalink
);
```

**Não troque** as chamadas com `assistant:<uuid>`: o Router não atende especialistas.

Três coisas mudam no app:

- **Histórico:** o Router não tem `chatId`. O app envia as mensagens anteriores.
- **Documento já enviado:** não há `file_id`. O app envia o PDF.
- **JSON:** o Router não confere o formato. O app valida antes de gravar.

## 5. Teste

1. `router.models.list()` mostra os modelos que o app usa. Faltou algum? Peça ao
   responsável pelo Router na Adalink.
2. Uma chamada comum e uma em stream respondem.
3. Com login, o consumo aparece no console, na organização da pessoa.
4. Organização sem saldo mostra um aviso, não um erro.

## Deu erro?

Mande ao time de desenvolvimento: app, organização, ambiente, horário, modelo, `code` e
`requestId`. **Nunca mande a chave.**
