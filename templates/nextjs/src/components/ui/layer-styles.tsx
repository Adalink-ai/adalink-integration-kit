import { SLIDE_RULES_ID, slideRulesCss } from "../../../node_modules/@astryxdesign/core/dist/Layer/layerSlideRules.js";

/**
 * As camadas suspensas do Astryx criam este `<style>` no navegador, sem nonce, e a CSP o bloqueia. A biblioteca
 * não cria outro se o id já existir: o servidor entrega as mesmas regras com o nonce. O módulo não é exportado
 * pelo pacote, por isso o caminho direto; o teste acusa se uma atualização mudar isso.
 */
export function LayerStyles({ nonce }: Readonly<{ nonce?: string }>) {
  return (
    <style id={SLIDE_RULES_ID} nonce={nonce}>
      {slideRulesCss()}
    </style>
  );
}
