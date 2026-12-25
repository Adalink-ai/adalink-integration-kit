# Telas e design system

O projeto já abre com um exemplo completo, a oficina "Pátio". Ele mostra o nível esperado. Troque tudo pelo produto do PRD; `npx telas conferir` acusa o que sobrar do exemplo.

As quatro fontes entram assim:

| Fonte | O que ela faz aqui | Onde |
| --- | --- | --- |
| Astryx | Os componentes reais das telas, os mesmos que o app publicado usa | `npx astryx component --list`, `npx astryx component Table` |
| Hallmark | A direção de tela de trabalho e as 16 regras que não se quebram | `guia/fontes/hallmark.md` |
| Hairline | A figura que mostra o objeto do produto | `guia/figuras.md` |
| Unslop | A limpeza do que tem cara de feito por IA | `guia/fontes/unslop.md` e `guia/fontes/unslop-sinais.md` |

## 1. Direção, antes de abrir qualquer arquivo

Responda por escrito em `src/marca.ts`:

1. **Quem usa, onde e com que pressa?** O conceito sai daí ("quadro de oficina", "livro-caixa", "pauta de redação"), nunca de um adjetivo ("moderno", "limpo").
2. **Qual é a assinatura?** O objeto do trabalho que só este produto tem: a semana dos boxes, a linha de prazos, a conta que se monta sozinha. É a tela inicial. Quatro cartões de número com uma tabela embaixo não é assinatura.
3. **Cor, letra e canto, cada um com um porquê ligado ao trabalho.** Não use Inter, Geist, Roboto nem a letra do sistema. As letras do Fontsource instalam com `npm install @fontsource-variable/<nome>`.

Antes de decidir, escreva três direções de verdade diferentes, uma linha cada: o objeto do trabalho que comanda a tela inicial, a letra, a cor e o canto. Fique com a que mais mostra o trabalho e menos lembra o exemplo da oficina. Se a sua é "tabela com abas em cima" ou repete o canto e a proporção de letra do exemplo, ainda não é uma direção.

Leia agora `guia/fontes/hallmark.md` e veja dois modelos de página do Astryx que se pareçam com a sua tela: `npx astryx template --list` e `npx astryx template <id>`. Use a estrutura deles, não o visual.

## 2. Design system

Mude `src/marca.ts` e `src/design-system.tsx`, rode `npx telas montar` e abra `pronto/design-system.html`. A página se monta sozinha a partir do tema: cores no claro e no escuro com contraste medido, letras, medidas, cantos, sombras, ícones, botões e campos em todos os estados, escolhas, tabela, avisos, janelas, navegação, movimento, figuras e peças do produto.

- `icones`: todos os que as telas usam, pelo menos cinco: destinos da navegação e ações que se repetem.
- `figuras`: as da Hairline que entram nas telas, com o lugar de uso.
- `pecas`: a assinatura e toda peça que o Astryx não tem.

**Entregue o design system e espere a aprovação antes de desenhar as telas.**

## 3. Telas

Uma por arquivo em `src/telas/`, registradas em `src/telas/index.ts` com os estados de cada uma.

- Toda tela do PRD, com dados de verdade: nomes brasileiros, valores quebrados, um item atrasado, um nome comprido.
- Quem busca dados mostra cheio, vazio, carregando e erro.
- Tabela, campo, botão, aba, janela e aviso são sempre do Astryx. Antes de usar um componente, leia `npx astryx component <Nome>`.
- Botão, linha e aba funcionam: `ir("ordens")` troca de tela; `ir("ordens", "vazio")` troca de estado.
- `src/produto.css` guarda só a assinatura e a largura das telas, com variáveis do tema.
- No celular a tela muda de forma: tabela larga vira lista, painel lateral vira página.
- A tela usa a largura que tem, até uns 1500 px. Coluna estreita no meio do monitor é site, não app.

### Acabamento

É o que separa uma tela pronta de um formulário em fundo branco. O `conferir` mede os quatro primeiros.

- **Três planos.** O chão do tema, a superfície de trabalho sobre ele e um destaque. Nenhuma cor passa de 85% da tela.
- **Um salto de tamanho.** O que a pessoa veio decidir tem perto do dobro da letra do texto (`type="display-3"` ou maior). O título diz a situação, "R$ 20.533,40 em ordens abertas", e não o nome da tela.
- **Linha sem buraco.** Um nome na esquerda e um botão a mil pixels na direita é linha vazia. Ponha no meio o dado que ajuda a decidir ou estreite a lista e use o lado.
- **Tela ocupada.** Um painel de cor com três linhas no meio está vazio. O conteúdo de uma das metades passa de 40% da altura.
- **Mostre, não liste.** Prazo vira linha do tempo, etapa vira percurso, quantidade vira barra, documento vira o papel. A tabela vem depois.
- **Resposta ao toque.** Linha, aba e peça da assinatura mudam no ponteiro, no foco e quando escolhidas, em até 240 ms.
- **Marca sobre documento fica na margem** ou em linha própria, nunca por cima do texto lido.

### As telas comuns também são do produto

Entrada, detalhe, cadastro, configuração e lista são onde a tela vira genérica. O exemplo tem uma de cada; leia o código antes de fazer a sua.

| Tela | O que fazer | No exemplo |
| --- | --- | --- |
| Entrada | A peça da assinatura em tamanho grande, com dado de verdade, e uma frase que diz o que a pessoa passa a saber. Nada de metade da tela em cor lisa | `Entrada.tsx` |
| Detalhe | O título é a situação, não o nome da coisa. O caminho até aqui desenhado, e a decisão com o efeito de cada saída | `Ordem.tsx` |
| Lista | Uma faixa em cima com o todo em proporção, e uma coluna desenhada com a peça da assinatura em miniatura | `Ordens.tsx` |
| Cadastro | Campos numa coluna estreita e, ao lado, a consequência: o que vai acontecer com o que foi escrito, mudando a cada escolha | `NovaOrdem.tsx` |
| Configuração | O efeito da regra desenhado, e os campos do item escolhido ao lado. Nada de lista com "Editar" e "Excluir" em cada linha. A lista de escolha ao lado é `SideNav` ou `RadioList`, alinhada à esquerda, e não botões | `Oficina.tsx` |

## 4. Limpeza

Passe por `guia/fontes/unslop-sinais.md` item por item nas telas prontas e corrija o que achar. O passo mais comum é tirar: cartão que não guarda uma coisa só, texto que explica a tela, ícone que repete o nome, cor em mais de um lugar.

## 5. Conferir

`npx telas conferir` monta tudo, roda as regras da Hallmark, abre cada tela em cada estado no claro, no escuro e no celular, mede contraste, corte e letra, e guarda as fotos em `fotos/`. Num app grande passa de um minuto: rode em segundo plano (`nohup npx telas conferir > conferir.txt 2>&1 &`) e leia `conferir.txt`.

**Olhe as fotos.** Zerar a lista é o mínimo, não a prova de que ficou bom. Pergunte de cada uma: daria para saber de que produto é sem ler o nome? O olho sabe onde ir primeiro? Se a resposta for não, volte à assinatura.

Entregue `pronto/design-system.html` e `pronto/telas.html` (arquivos únicos, abrem sem internet) e `pronto/telas.md`, que a equipe usa para construir o app com as mesmas peças.
