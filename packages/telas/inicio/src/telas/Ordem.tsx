import { ir } from "@adaflow/telas/prototipo";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { List, ListItem } from "@astryxdesign/core/List";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { reais } from "../dados";

/** Horas úteis de cada etapa: a largura no percurso é o tempo que ela levou. */
const ETAPAS = [
  { nome: "Desmontagem", horas: 6, quem: "Adilson", situacao: "feita" },
  { nome: "Espera do rolamento", horas: 7.5, quem: "Auto Peças Contorno", situacao: "parada" },
  { nome: "Montagem", horas: 6, quem: "Adilson, até 13:00", situacao: "agora" },
  { nome: "Teste na rua", horas: 3, quem: "Jéssica", situacao: "falta" },
];
const SAIDAS = [
  { id: "hoje", nome: "Entregar hoje, 17:00", efeito: "Adilson faz 2 h extras.", rota: "6:00, no horário", custo: 148 },
  { id: "troca", nome: "Mandar a SDC-1H93 no lugar", efeito: "A revisão dela passa para segunda.", rota: "6:00, no horário", custo: 0 },
  { id: "amanha", nome: "Entregar amanhã, 11:00", efeito: "Três clientes precisam ser avisados.", rota: "11:00, 5 h depois", custo: 0 },
];
const PECAS = [
  { nome: "Kit de embreagem 430 mm", detalhe: "Instalado", valor: 5890 },
  { nome: "Rolamento de encosto", detalhe: "Chegou hoje, 10:40", valor: 610 },
  { nome: "Mão de obra", detalhe: "15 h de tabela", valor: 2140 },
];

/** Detalhe de uma coisa: a situação no título, o caminho até aqui desenhado e a decisão com o efeito de cada saída. */
export function Ordem() {
  const [saida, setSaida] = useState("hoje");
  const avisar = useToast();
  const escolhida = SAIDAS.find((s) => s.id === saida)!;
  return (
    <Moldura atual="ordens">
      <VStack gap={6}>
        <VStack gap={1}>
          <Heading level={1} type="display-3">A RQK-4D27 ainda pega a rota de amanhã se sair hoje</Heading>
          <Text type="supporting" textWrap="wrap">OS 4812, Volvo FH 460, box 1. Rota de Betim amanhã, 6:00.</Text>
        </VStack>
        <ol className="percurso" aria-label="Etapas da ordem">
          {ETAPAS.map((e) => (
            <li key={e.nome} data-situacao={e.situacao} style={{ flexGrow: e.horas }}>
              <strong>{e.horas.toLocaleString("pt-BR")} h</strong>
              <span>{e.nome}</span>
              <Text type="supporting" textWrap="wrap">{e.quem}</Text>
            </li>
          ))}
        </ol>
        <div className="duas-colunas">
          <VStack gap={5} className="superficie">
            <Heading level={2}>Como a rota sai</Heading>
            <div className="decisao">
              <RadioList label="Saída para a rota de Betim" isLabelHidden value={saida} onChange={setSaida}>
                {SAIDAS.map((s) => (
                  <RadioListItem key={s.id} value={s.id} label={s.nome} description={s.efeito} />
                ))}
              </RadioList>
              <div className="efeito" aria-live="polite">
                <div><Text>Betim sai amanhã às</Text><strong>{escolhida.rota}</strong></div>
                <div><Text>Soma à ordem</Text><strong>{reais(escolhida.custo)}</strong></div>
              </div>
            </div>
            <HStack>
              <Button variant="primary" label="Confirmar saída" onClick={() => avisar({ body: `${escolhida.nome}. A rota de Betim foi avisada.` })} />
            </HStack>
          </VStack>
          <VStack gap={2} className="superficie">
            <Heading level={2}>{reais(PECAS.reduce((soma, p) => soma + p.valor, 0) + escolhida.custo)}</Heading>
            <List hasDividers>
              {PECAS.map((p) => (
                <ListItem key={p.nome} label={p.nome} description={p.detalhe} endContent={<Text hasTabularNumbers>{reais(p.valor)}</Text>} />
              ))}
            </List>
            <HStack><Button variant="ghost" label="Ver todas as ordens" onClick={() => ir("ordens")} /></HStack>
          </VStack>
        </div>
      </VStack>
    </Moldura>
  );
}
