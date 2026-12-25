import { Text } from "@astryxdesign/core/Text";
import { AGORA, BOXES, DIAS, HORAS_DA_SEMANA, type Servico, SITUACOES } from "../dados";

const parte = (horas: number) => `${(horas / HORAS_DA_SEMANA) * 100}%`;

/** Onde a ordem que está sendo escrita vai cair. */
export interface Encaixe {
  box: number;
  inicio: number;
  duracao: number;
  nome: string;
}

/** A assinatura do produto: a semana inteira, com o tamanho de cada serviço nas horas que ele leva. */
export function SemanaDosBoxes({ servicos, aoAbrir, encaixe }: { servicos: Servico[]; aoAbrir: (s: Servico) => void; encaixe?: Encaixe }) {
  return (
    <div className="semana" role="region" aria-label="Semana dos boxes" tabIndex={0}>
      <div className="semana-grade">
        <div />
        {DIAS.map((dia, i) => (
          <div key={dia} className="semana-dia" data-hoje={i === Math.floor(AGORA / 9) || undefined}>
            <Text type="label">{dia}</Text>
            {i === Math.floor(AGORA / 9) && <Text type="supporting">agora, 11:30</Text>}
          </div>
        ))}
        {BOXES.map((box) => (
          <div key={box.numero} style={{ display: "contents" }}>
            <div className="semana-box">
              <Text type="label">Box {box.numero}</Text>
              <Text type="supporting">{box.uso}</Text>
            </div>
            <div className="semana-faixa">
              {servicos
                .filter((s) => s.box === box.numero)
                .map((s) => (
                  <button
                    key={s.ordem}
                    type="button"
                    className="servico"
                    data-situacao={s.situacao}
                    style={{ insetInlineStart: parte(s.inicio), width: parte(s.duracao) }}
                    aria-label={`${s.placa}, ${s.servico}, ${SITUACOES[s.situacao].nome}, previsão ${s.previsao}`}
                    onClick={() => aoAbrir(s)}
                  >
                    {s.prometido !== undefined && (
                      <span className="alem-do-prazo" style={{ insetInlineStart: `${((s.prometido - s.inicio) / s.duracao) * 100}%` }}>
                        +7 h 30
                      </span>
                    )}
                    <span className="placa">{s.placa}</span>
                    <span className="resumo">{s.servico}</span>
                  </button>
                ))}
              {encaixe?.box === box.numero && (
                <span className="encaixe" style={{ insetInlineStart: parte(encaixe.inicio), width: parte(encaixe.duracao) }}>
                  <span className="placa">{encaixe.nome}</span>
                </span>
              )}
              <span className="agora" style={{ insetInlineStart: parte(AGORA) }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
