import { ir } from "@adaflow/telas/prototipo";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { pixel, proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { reais, SERVICOS, type Servico, SITUACOES } from "../dados";

type Linha = Servico & Record<string, unknown>;

const COLUNAS: TableColumn<Linha>[] = [
  {
    key: "ordem",
    header: "Ordem",
    width: pixel(110),
    renderCell: (s) => (
      <Link href="#semana" onClick={(e) => { e.preventDefault(); ir("semana"); }}>
        {s.ordem}
      </Link>
    ),
  },
  { key: "placa", header: "Placa", width: pixel(120), renderCell: (s) => <Text hasTabularNumbers>{s.placa}</Text> },
  { key: "servico", header: "Serviço", width: proportional(2) },
  { key: "mecanico", header: "Mecânico", width: proportional(1) },
  {
    key: "situacao",
    header: "Situação",
    width: pixel(170),
    renderCell: (s) => (
      <HStack gap={2} align="center">
        <StatusDot variant={SITUACOES[s.situacao].ponto} label="" aria-hidden />
        <Text>{SITUACOES[s.situacao].nome}</Text>
      </HStack>
    ),
  },
  { key: "previsao", header: "Previsão", width: pixel(140) },
  { key: "valor", header: "Valor", align: "end", width: pixel(130), renderCell: (s) => <Text hasTabularNumbers>{reais(s.valor)}</Text> },
];

function Ordens({ buscaInicial = "" }: { buscaInicial?: string }) {
  const [busca, setBusca] = useState(buscaInicial);
  const [recorte, setRecorte] = useState("abertas");
  const linhas = SERVICOS.filter(
    (s) =>
      (recorte === "todas" || s.situacao !== "pronto") &&
      `${s.ordem} ${s.placa} ${s.servico} ${s.mecanico}`.toLowerCase().includes(busca.toLowerCase()),
  ) as Linha[];
  return (
    <Moldura atual="ordens">
      <VStack gap={5}>
        <div className="cabecalho">
          <Heading level={1}>Ordens de serviço</Heading>
          <HStack gap={3} align="center" wrap="wrap">
            <SegmentedControl label="Quais ordens mostrar" value={recorte} onChange={setRecorte}>
              <SegmentedControlItem value="abertas" label="Abertas" />
              <SegmentedControlItem value="todas" label="Todas" />
            </SegmentedControl>
            <TextInput
              label="Buscar ordem"
              isLabelHidden
              type="search"
              startIcon="search"
              placeholder="Placa, serviço ou mecânico"
              value={busca}
              onChange={setBusca}
              hasClear
              width={280}
            />
          </HStack>
        </div>
        <Table
          data={linhas}
          columns={COLUNAS}
          idKey="ordem"
          density="balanced"
          hasHover
          emptyState={
            <EmptyState
              title={`Nenhuma ordem com "${busca}"`}
              description="Confira a placa ou procure também nas ordens prontas."
              actions={<Button label="Limpar busca" onClick={() => setBusca("")} />}
            />
          }
        />
      </VStack>
    </Moldura>
  );
}

export const OrdensCheia = () => <Ordens />;
export const OrdensSemResultado = () => <Ordens buscaInicial="KLM-0000" />;
