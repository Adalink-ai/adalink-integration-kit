import { Button } from "@astryxdesign/core/Button";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Selector } from "@astryxdesign/core/Selector";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { useState } from "react";
import { Moldura } from "../componentes/Moldura";
import { BOXES, EQUIPE } from "../dados";

const [ABRE, FECHA] = [6, 20];
const HORAS = Array.from({ length: FECHA - ABRE + 1 }, (_, i) => ABRE + i);
const parte = (horas: number) => `${(horas / (FECHA - ABRE)) * 100}%`;
const opcoes = (de: number, ate: number) => HORAS.filter((h) => h >= de && h <= ate).map((h) => `${h}:00`);

/** Configuração que mostra o efeito: mexer no horário mexe na barra do dia e nas horas da semana. */
export function Oficina() {
  const [boxes, setBoxes] = useState(BOXES);
  const [numero, setNumero] = useState(1);
  const avisar = useToast();
  const horas = boxes.reduce((soma, b) => soma + (b.fecha - b.abre) * 5, 0);
  const aberto = boxes.find((b) => b.numero === numero)!;
  const mudar = (parcial: Partial<(typeof BOXES)[number]>) => setBoxes(boxes.map((b) => (b.numero === numero ? { ...b, ...parcial } : b)));
  return (
    <Moldura atual="oficina">
      <VStack gap={5}>
        <Heading level={1} type="display-3">A oficina atende {horas} horas por semana</Heading>
        <div className="ajustes">
          <div className="superficie dia">
            <div className="dia-horas" aria-hidden="true">
              {HORAS.filter((h) => h % 2 === 0).map((h) => <span key={h} style={{ insetInlineStart: parte(h - ABRE) }}>{h}h</span>)}
            </div>
            {boxes.map((b) => (
              <button key={b.numero} type="button" className="dia-box" aria-pressed={b.numero === numero} onClick={() => setNumero(b.numero)}>
                <span><Text type="label">Box {b.numero}</Text><Text type="supporting">{b.uso}</Text></span>
                <span className="dia-faixa">
                  <span style={{ insetInlineStart: parte(b.abre - ABRE), width: parte(b.fecha - b.abre) }}>{b.abre}h às {b.fecha}h</span>
                </span>
              </button>
            ))}
          </div>
          <VStack gap={4} className="superficie">
            <Heading level={2}>Box {aberto.numero}, {aberto.uso.toLowerCase()}</Heading>
            <HStack gap={3}>
              <Selector label="Abre" options={opcoes(ABRE, aberto.fecha - 1)} value={`${aberto.abre}:00`} onChange={(v) => v && mudar({ abre: Number.parseInt(v, 10) })} />
              <Selector label="Fecha" options={opcoes(aberto.abre + 1, FECHA)} value={`${aberto.fecha}:00`} onChange={(v) => v && mudar({ fecha: Number.parseInt(v, 10) })} />
            </HStack>
            <Selector label="Responsável" options={EQUIPE.map((p) => p.nome)} value={aberto.responsavel} onChange={(v) => v && mudar({ responsavel: v })} />
            <HStack gap={2}>
              <Button variant="primary" label="Salvar horário" isDisabled={boxes === BOXES} onClick={() => avisar({ body: `Box ${aberto.numero} atende das ${aberto.abre}:00 às ${aberto.fecha}:00.` })} />
              <Button variant="ghost" label="Desfazer" isDisabled={boxes === BOXES} onClick={() => setBoxes(BOXES)} />
            </HStack>
          </VStack>
        </div>
      </VStack>
    </Moldura>
  );
}
