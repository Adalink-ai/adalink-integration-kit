# 0003: Astryx como base de componentes

- **Data:** 2026-12-22
- **Situação:** aceita

## Contexto

O app precisa de componentes acessíveis e tema por variáveis, sem carregar cópia de componente no repositório. O Astryx
está em beta.

## Decisão

- Versão exata, importada só por `src/components/ui`. O lint reprova import direto.
- A identidade do app fica em `src/app/theme.css`, sobre o tema neutro.
- Os botões passam por um componente nosso, que garante 44 px de altura. O maior do Astryx tem 36.

## Consequências

- Atualizar ou trocar a biblioteca mexe numa pasta só.
- A CSP libera o atributo `style`, usado pelo Astryx para posicionar. Folha de estilo e script continuam com nonce.
- O Astryx cria no navegador o estilo das camadas suspensas, sem nonce. `LayerStyles` o entrega pelo servidor. O teste ao
  lado acusa se uma atualização da biblioteca mudar isso.

## Alternativas descartadas

- **shadcn/ui com Tailwind:** cada componente vira código deste repositório para manter.
