import { ir } from "@adaflow/telas/prototipo";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { List, ListItem } from "@astryxdesign/core/List";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { SemanaDosBoxes } from "../componentes/SemanaDosBoxes";
import { SERVICOS, SITUACOES } from "../dados";
import { marca } from "../marca";

/** Antes de entrar, o produto se apresenta trabalhando: a assinatura em tamanho real, e não um painel de cor. */
function Porta({ falhou = false }: { falhou?: boolean }) {
  const entrar = () => ir("semana");
  return (
    <main className="entrada">
      <div className="entrada-topo">
        <VStack gap={3}>
          <Text type="label">{marca.nome}</Text>
          <Heading level={1} type="display-1">Saiba hoje qual caminhão não sai amanhã</Heading>
        </VStack>
        <VStack gap={3} align="start">
          {falhou && <Banner status="error" title="O Adaflow não respondeu" description="Nada se perdeu. Tente de novo em um minuto." />}
          <Text type="large" textWrap="wrap">Cada serviço ocupa no box as horas que leva. O que passou do prazo aparece em vermelho.</Text>
          <Button variant="primary" size="lg" label={falhou ? "Tentar de novo" : "Entrar com o Adaflow"} onClick={entrar} />
        </VStack>
      </div>
      <div className="so-computador">
        <SemanaDosBoxes servicos={SERVICOS} aoAbrir={entrar} />
      </div>
      <div className="superficie so-celular">
        <List hasDividers>
          {SERVICOS.slice(0, 5).map((s) => (
            <ListItem
              key={s.ordem}
              label={`${s.placa}, box ${s.box}`}
              description={`${s.servico}. ${SITUACOES[s.situacao].nome}`}
              startContent={<StatusDot variant={SITUACOES[s.situacao].ponto} label={SITUACOES[s.situacao].nome} />}
            />
          ))}
        </List>
      </div>
    </main>
  );
}

export const Entrada = () => <Porta />;
export const EntradaComFalha = () => <Porta falhou />;
