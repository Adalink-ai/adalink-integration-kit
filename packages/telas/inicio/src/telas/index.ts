import type { Tela } from "@adaflow/telas/prototipo";
import { NovaOrdem, NovaOrdemComErro } from "./NovaOrdem";
import { Oficina } from "./Oficina";
import { OrdensCheia, OrdensSemResultado } from "./Ordens";
import { SemanaCarregando, SemanaCheia, SemanaComErro, SemanaVazia } from "./Semana";

/** Toda tela do PRD entra aqui, com os estados que ela tem. O primeiro estado é o que abre. */
export const telas: Tela[] = [
  {
    id: "semana",
    titulo: "Semana",
    estados: { cheio: SemanaCheia, vazio: SemanaVazia, carregando: SemanaCarregando, erro: SemanaComErro },
  },
  { id: "ordens", titulo: "Ordens", estados: { cheio: OrdensCheia, "sem resultado": OrdensSemResultado } },
  { id: "nova", titulo: "Nova ordem", estados: { cheio: NovaOrdem, "erro ao salvar": NovaOrdemComErro } },
  { id: "oficina", titulo: "Oficina", estados: { cheio: Oficina } },
];
