import { ir } from "@adaflow/telas/prototipo";
import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Link } from "@astryxdesign/core/Link";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { List, ListItem } from "@astryxdesign/core/List";
import { pixel, proportional, Table, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { AGORA, HORAS_DA_SEMANA, reais, SERVICOS, type Servico, type Situacao, SITUACOES } from "../dados";

type Linha = Servico & Record<string, unknown>;

const parte = (horas: number) => `${(horas / HORAS_DA_SEMANA) * 100}%`;

/** A mesma semana da tela inicial em uma linha: a tabela mostra quando, sem abrir a ordem. */
function Trecho({ servico: s }: { servico: Servico }) {
  return (
    <span className="trecho" aria-hidden="true">
      <span data-situacao={s.situacao} style={{ insetInlineStart: parte(s.inicio), width: parte(s.duracao) }} />
      <i style={{ insetInlineStart: parte(AGORA) }} />
    </span>
  );
}

const ABERTAS: Situacao[] = ["atrasado", "peca", "andamento", "marcado"];
const totalDe = (situacao: Situacao) => SERVICOS.filter((s) => s.situacao === situacao).reduce((soma, s) => soma + s.valor, 0);

/** Onde está o dinheiro aberto: a largura de cada parte é o valor dela. */
function ValorAberto() {
  return (
    <ul className="valor-aberto">
      {ABERTAS.map((s) => (
        <li key={s} data-situacao={s} style={{ flexGrow: totalDe(s) }}>
          <Text type="supporting" color="inherit">{SITUACOES[s].nome}</Text>
          <strong>{reais(totalDe(s))}</strong>
        </li>
      ))}
    </ul>
  );
}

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
  { key: "servico", header: "Serviço", width: proportional(1) },
  { key: "semana", header: "Na semana", width: proportional(1), renderCell: (s) => <Trecho servico={s} /> },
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
          <Heading level={1} type="display-3">{reais(ABERTAS.reduce((soma, s) => soma + totalDe(s), 0))} em ordens abertas</Heading>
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
        <ValorAberto />
        <div className="superficie so-celular">
          <List hasDividers>
            {linhas.map((s) => (
              <ListItem
                key={s.ordem}
                label={`${s.placa}, ${s.servico.toLowerCase()}`}
                description={<><Text type="supporting">{SITUACOES[s.situacao].nome}. {s.previsao}. {reais(s.valor)}</Text><Trecho servico={s} /></>}
                onClick={() => ir("semana")}
              />
            ))}
          </List>
          {linhas.length === 0 && <EmptyState title={`Nenhuma ordem com "${busca}"`} description="Confira a placa ou procure também nas ordens prontas." />}
        </div>
        <div className="superficie tabela so-computador">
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
        </div>
      </VStack>
    </Moldura>
  );
}

export const OrdensCheia = () => <Ordens />;
export const OrdensSemResultado = () => <Ordens buscaInicial="KLM-0000" />;
