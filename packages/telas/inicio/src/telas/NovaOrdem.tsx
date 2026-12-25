import { ir } from "@adaflow/telas/prototipo";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { SemanaDosBoxes } from "../componentes/SemanaDosBoxes";
import { BOXES, reais, SERVICOS } from "../dados";

const TRABALHOS = [
  { nome: "Troca de óleo e filtros", horas: 5, valor: 890, box: 3 },
  { nome: "Freio dianteiro e pastilhas", horas: 8, valor: 2140, box: 1 },
  { nome: "Alinhamento e balanceamento", horas: 6, valor: 760, box: 4 },
];
/** Primeira hora livre de cada box, e como ela se lê. */
const LIVRE: Record<number, { inicio: number; quando: string }> = {
  1: { inicio: 36, quando: "sexta, 8:00" },
  2: { inicio: 41, quando: "sexta, 13:00" },
  3: { inicio: 25, quando: "quarta, 15:00" },
  4: { inicio: 24, quando: "quarta, 14:00" },
};

/** Formulário com consequência: cada escolha à esquerda muda a semana, o preço e o prazo à direita. */
function Formulario({ comErro = false }: { comErro?: boolean }) {
  const [placa, setPlaca] = useState("TKM-6B18");
  const [trabalho, setTrabalho] = useState(TRABALHOS[0]!.nome);
  const [box, setBox] = useState("3");
  const escolhido = TRABALHOS.find((t) => t.nome === trabalho)!;
  const livre = LIVRE[Number(box)]!;
  return (
    <Moldura atual="ordens">
      <VStack gap={5}>
        <Heading level={1} type="display-3">Nova ordem</Heading>
        {comErro && <Banner status="error" title="A ordem não foi salva" description="A rede da oficina caiu. O que você escreveu continua aqui." />}
        <div className="formulario">
          <VStack gap={5} className="superficie">
            <TextInput label="Placa" value={placa} onChange={(v) => setPlaca(v.toUpperCase())} width={180} />
            <Selector
              label="Serviço"
              options={TRABALHOS.map((t) => t.nome)}
              value={trabalho}
              onChange={(v) => {
                const novo = TRABALHOS.find((t) => t.nome === v);
                if (!novo) return;
                setTrabalho(novo.nome);
                setBox(String(novo.box));
              }}
            />
            <RadioList label="Box" value={box} onChange={setBox}>
              {BOXES.map((b) => (
                <RadioListItem key={b.numero} value={String(b.numero)} label={`Box ${b.numero}, ${b.uso.toLowerCase()}`} description={`Livre ${LIVRE[b.numero]!.quando}. ${b.responsavel}.`} />
              ))}
            </RadioList>
            <HStack gap={2}>
              <Button variant="primary" label={comErro ? "Tentar de novo" : "Abrir ordem"} isDisabled={!placa.trim()} onClick={() => ir("semana")} />
              <Button variant="ghost" label="Cancelar" onClick={() => ir("ordens")} />
            </HStack>
          </VStack>
          <VStack gap={4} aria-live="polite">
            <div className="consequencia">
              <div><Text type="supporting">Entra no box {box}</Text><strong>{livre.quando}</strong></div>
              <div><Text type="supporting">Ocupa</Text><strong>{escolhido.horas} h</strong></div>
              <div><Text type="supporting">Preço de tabela</Text><strong>{reais(escolhido.valor)}</strong></div>
            </div>
            <SemanaDosBoxes servicos={SERVICOS} aoAbrir={() => ir("ordens")} encaixe={{ box: Number(box), inicio: livre.inicio, duracao: Math.min(escolhido.horas, 45 - livre.inicio), nome: placa }} />
          </VStack>
        </div>
      </VStack>
    </Moldura>
  );
}

export const NovaOrdem = () => <Formulario />;
export const NovaOrdemComErro = () => <Formulario comErro />;
