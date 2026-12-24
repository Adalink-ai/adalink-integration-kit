import type { PecaDoProduto } from "@adaflow/telas/design-system";
import { Drawer as Gaveteiro } from "@lucasmarkes/hairline/react";
import { CalendarRange, CircleAlert, Clock, Plus, Search, Truck, UserRound, Wrench } from "lucide-react";
import { SemanaDosBoxes } from "./componentes/SemanaDosBoxes";
import { SERVICOS } from "./dados";

/** O que só este produto tem e a página do design system precisa mostrar. */
export const icones = { CalendarRange, Wrench, Truck, UserRound, Clock, CircleAlert, Search, Plus };

export const figuras: PecaDoProduto[] = [
  {
    nome: "Gaveteiro",
    uso: "Só no estado vazio da semana. O ponteiro abre uma gaveta.",
    peca: <Gaveteiro className="figura" label="Gaveteiro de ferramentas" />,
  },
];

export const pecas: PecaDoProduto[] = [
  {
    nome: "Semana dos boxes",
    uso: "Tela inicial, uma vez por tela. O contorno vermelho é atraso, o tracejado é espera de peça.",
    peca: <SemanaDosBoxes servicos={SERVICOS} aoAbrir={() => {}} />,
  },
];
