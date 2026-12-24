# @adaflow/telas

Telas e design system de um app Adaflow antes do código do app: protótipo navegável com os componentes reais do Astryx, figura da Hairline e conferência pelas regras da Hallmark e do Unslop. É o que o Arquiteto de Squads usa, e o template `nextjs` do kit usa o mesmo Astryx.

```bash
npx @adaflow/telas novo telas
cd telas && npm install
npx telas montar     # pronto/design-system.html, pronto/telas.html (arquivos únicos) e pronto/codigo.md
npx telas conferir   # regras, contraste, celular e fotos em fotos/
```

Leia `guia/COMECE-AQUI.md` no projeto criado. O `conferir` abre o Chrome ou o Chromium instalado; também o do espaço de trabalho do Adaflow; em outro lugar, informe `CHROME_PATH`.

## Créditos

- [Astryx](https://github.com/meta/astryx), Meta, MIT.
- [Hairline](https://github.com/lucasmarkes/hairline), Lucas Marques, MIT.
- Hallmark, MIT: `vendor/hallmark` e trechos em `guia/fontes/hallmark.md`.
- Unslop, Damir Sokolovsky (@heydamir), CC BY 4.0: `guia/fontes/unslop.md` e `guia/fontes/unslop-sinais.md`.
