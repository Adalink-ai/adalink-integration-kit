import { ir } from "@adaflow/telas/prototipo";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Drawer, DrawerHeader } from "@astryxdesign/core/Drawer";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { List, ListItem } from "@astryxdesign/core/List";
import { MetadataList, MetadataListItem } from "@astryxdesign/core/MetadataList";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { Drawer as Gaveteiro } from "@lucasmarkes/hairline/react";
import { Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { SemanaDosBoxes } from "../componentes/SemanaDosBoxes";
import { DECISOES, EQUIPE, reais, SERVICOS, type Servico, SITUACOES } from "../dados";

function Cabecalho({ titulo = "Semana de 14 a 18 de julho", resumo }: { titulo?: string; resumo?: ReactNode }) {
  return (
    <div className="cabecalho">
      <VStack gap={1}>
        <Heading level={1} type="display-3">{titulo}</Heading>
        {resumo}
      </VStack>
      <Button variant="primary" label="Abrir ordem" icon={<Icon icon={Plus} />} onClick={() => ir("nova")} />
    </div>
  );
}

export function SemanaCheia() {
  const [aberto, setAberto] = useState<Servico | null>(null);
  const avisar = useToast();
  return (
    <Moldura atual="semana">
      <VStack gap={6}>
        <Cabecalho
          titulo="O caminhão da rota de Betim passou 7 h 30 do prazo"
          resumo={
            <dl className="numeros">
              <div><dt>em andamento</dt><dd>2</dd></div>
              <div><dt>atrasado</dt><dd>1</dd></div>
              <div><dt>esperando peça</dt><dd>1</dd></div>
            </dl>
          }
        />
        <div className="so-computador">
          <SemanaDosBoxes servicos={SERVICOS} aoAbrir={setAberto} />
        </div>
        <div className="superficie so-celular">
          <List hasDividers>
            {SERVICOS.filter((s) => s.situacao !== "pronto").map((s) => (
              <ListItem
                key={s.ordem}
                label={`${s.placa}, box ${s.box}`}
                description={`${s.servico}. ${s.previsao}`}
                startContent={<StatusDot variant={SITUACOES[s.situacao].ponto} label={SITUACOES[s.situacao].nome} />}
                onClick={() => setAberto(s)}
              />
            ))}
          </List>
        </div>
        <div className="duas-colunas">
          <VStack gap={2} className="superficie">
            <Heading level={2}>Para resolver hoje</Heading>
            <List hasDividers>
              {DECISOES.map((d) => (
                <ListItem
                  key={d.ordem}
                  label={d.titulo}
                  description={
                    <VStack gap={2} align="start">
                      <Text type="supporting" textWrap="wrap">{d.detalhe}</Text>
                      <Button size="sm" label={d.acao} onClick={() => setAberto(SERVICOS.find((s) => s.ordem === d.ordem) ?? null)} />
                    </VStack>
                  }
                />
              ))}
            </List>
          </VStack>
          <VStack gap={2} className="superficie">
            <Heading level={2}>Equipe</Heading>
            <List>
              {EQUIPE.map((p) => (
                <ListItem
                  key={p.nome}
                  startContent={<Avatar name={p.nome} size="sm" />}
                  label={p.nome}
                  description={p.agora}
                  endContent={
                    <div className="horas">
                      <ProgressBar label={`Horas marcadas para ${p.nome}`} isLabelHidden value={p.horas} max={44} variant="neutral" />
                      <Text type="supporting" hasTabularNumbers>{p.horas} de 44 h</Text>
                    </div>
                  }
                />
              ))}
            </List>
          </VStack>
        </div>
      </VStack>
      <Drawer isOpen={aberto !== null} onOpenChange={(a) => !a && setAberto(null)} label="Resumo da ordem">
        {aberto && (
          <>
            <DrawerHeader title={`${aberto.ordem}, ${aberto.placa}`} />
            <VStack gap={5} padding={4}>
              <Text type="large">{aberto.servico}</Text>
              <MetadataList>
                <MetadataListItem label="Veículo">{aberto.veiculo}</MetadataListItem>
                <MetadataListItem label="Situação">{SITUACOES[aberto.situacao].nome}</MetadataListItem>
                <MetadataListItem label="Mecânico">{aberto.mecanico}</MetadataListItem>
                <MetadataListItem label="Previsão">{aberto.previsao}</MetadataListItem>
                <MetadataListItem label="Valor">{reais(aberto.valor)}</MetadataListItem>
              </MetadataList>
              <HStack gap={2}>
                <Button
                  variant="primary"
                  label="Mudar previsão"
                  onClick={() => {
                    setAberto(null);
                    avisar({ body: `Previsão da ${aberto.placa} mudada para hoje, 17:00.` });
                  }}
                />
                <Button label="Ver ordem completa" onClick={() => ir("ordens")} />
              </HStack>
            </VStack>
          </>
        )}
      </Drawer>
    </Moldura>
  );
}

export function SemanaVazia() {
  return (
    <Moldura atual="semana">
      <VStack gap={6}>
        <Cabecalho />
        <EmptyState
          icon={<Gaveteiro className="figura" label="Gaveteiro de ferramentas com uma gaveta aberta e vazia" />}
          title="Nenhum serviço marcado nesta semana"
          description="Abra a primeira ordem e escolha o box. Ela aparece aqui no dia e na hora marcados."
          headingLevel={2}
          actions={<Button variant="primary" label="Abrir ordem" onClick={() => ir("nova")} />}
        />
      </VStack>
    </Moldura>
  );
}

export function SemanaCarregando() {
  return (
    <Moldura atual="semana">
      <VStack gap={6}>
        <Cabecalho />
        <VStack gap={2} aria-busy="true" aria-label="Carregando a semana">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={84} index={i} />
          ))}
        </VStack>
      </VStack>
    </Moldura>
  );
}

export function SemanaComErro() {
  return (
    <Moldura atual="semana">
      <VStack gap={6}>
        <Cabecalho />
        <Banner
          status="error"
          title="Não foi possível carregar a semana"
          description="O sistema da frota não respondeu. As ordens já abertas continuam salvas."
          endContent={<Button label="Tentar de novo" onClick={() => ir("semana", "carregando")} />}
        />
      </VStack>
    </Moldura>
  );
}
