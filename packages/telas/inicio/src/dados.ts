// Dados de exemplo com cara de verdade: nomes, placas, valores e atrasos que o dia a dia tem.
export type Situacao = "andamento" | "atrasado" | "peca" | "pronto" | "marcado";
export interface Servico {
  ordem: string;
  placa: string;
  veiculo: string;
  servico: string;
  mecanico: string;
  box: number;
  /** Horas úteis contadas de segunda às 8h; o dia tem 9 horas. */
  inicio: number;
  duracao: number;
  situacao: Situacao;
  /** Hora prometida, na mesma conta de `inicio`; só importa em serviço atrasado. */
  prometido?: number;
  previsao: string;
  valor: number;
}

export const DIAS = ["Seg 14", "Ter 15", "Qua 16", "Qui 17", "Sex 18"];
export const BOXES = [
  { numero: 1, uso: "Pesados", abre: 7, fecha: 18, responsavel: "Adilson Prates" },
  { numero: 2, uso: "Pesados", abre: 8, fecha: 17, responsavel: "Jéssica Moura" },
  { numero: 3, uso: "Elétrica", abre: 8, fecha: 17, responsavel: "Marcos Yamada" },
  { numero: 4, uso: "Pneus", abre: 8, fecha: 12, responsavel: "Caio Bittencourt" },
];
export const HORAS_DA_SEMANA = 45;
export const AGORA = 21.5;

export const SITUACOES: Record<Situacao, { nome: string; ponto: "success" | "warning" | "error" | "accent" | "neutral" }> = {
  andamento: { nome: "Em andamento", ponto: "accent" },
  atrasado: { nome: "Atrasado", ponto: "error" },
  peca: { nome: "Esperando peça", ponto: "warning" },
  pronto: { nome: "Pronto", ponto: "success" },
  marcado: { nome: "Marcado", ponto: "neutral" },
};

export const SERVICOS: Servico[] = [
  { ordem: "OS 4812", placa: "RQK-4D27", veiculo: "Volvo FH 460", servico: "Troca de embreagem", mecanico: "Adilson Prates", box: 1, inicio: 2, duracao: 19.5, situacao: "atrasado", prometido: 14, previsao: "Ter 15, 13:00", valor: 8640 },
  { ordem: "OS 4826", placa: "SDC-1H93", veiculo: "Scania R450", servico: "Revisão dos 120 mil km", mecanico: "Adilson Prates", box: 1, inicio: 25, duracao: 11, situacao: "marcado", previsao: "Qui 17, 17:00", valor: 3275.5 },
  { ordem: "OS 4815", placa: "QOP-7B10", veiculo: "Mercedes Atego 2430", servico: "Freio traseiro e lonas", mecanico: "Jéssica Moura", box: 2, inicio: 0.5, duracao: 7.5, situacao: "pronto", previsao: "Seg 14, 16:00", valor: 1980 },
  { ordem: "OS 4819", placa: "RTL-2F54", veiculo: "Iveco Daily 35-150", servico: "Vazamento no arrefecimento", mecanico: "Jéssica Moura", box: 2, inicio: 10, duracao: 15, situacao: "peca", previsao: "Qua 16, 15:00", valor: 1142.9 },
  { ordem: "OS 4831", placa: "QPA-9C38", veiculo: "VW Constellation 24.280", servico: "Suspensão dianteira", mecanico: "Jéssica Moura", box: 2, inicio: 28, duracao: 13, situacao: "marcado", previsao: "Sex 18, 12:00", valor: 4410 },
  { ordem: "OS 4822", placa: "SGN-5E61", veiculo: "Volvo VM 270", servico: "Alternador e chicote", mecanico: "Marcos Yamada", box: 3, inicio: 15, duracao: 10, situacao: "andamento", previsao: "Qua 16, 15:00", valor: 2305 },
  { ordem: "OS 4808", placa: "RBT-3A72", veiculo: "Ford Cargo 1719", servico: "Troca de óleo e filtros", mecanico: "Marcos Yamada", box: 3, inicio: 1, duracao: 5, situacao: "pronto", previsao: "Seg 14, 14:00", valor: 890 },
  { ordem: "OS 4829", placa: "SEV-8J05", veiculo: "DAF XF 480", servico: "Alinhamento", mecanico: "Caio Bittencourt", box: 4, inicio: 18, duracao: 6, situacao: "andamento", previsao: "Qua 16, 14:00", valor: 760 },
];

export const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O que o chefe da oficina precisa resolver agora, com quem e por quê. */
export const DECISOES = [
  { ordem: "OS 4812", titulo: "RQK-4D27 está 7 h 30 além do prazo", detalhe: "Faltou o rolamento de encosto. Rota de Betim sai amanhã às 6:00 com este caminhão.", acao: "Mudar previsão" },
  { ordem: "OS 4819", titulo: "RTL-2F54 espera a bomba d'água", detalhe: "Auto Peças Contorno prometeu para hoje até 14:00. Pedido 77.310.", acao: "Cobrar fornecedor" },
  { ordem: "OS 4826", titulo: "SDC-1H93 entra amanhã às 8:00 sem peças separadas", detalhe: "Faltam 4 filtros e 38 litros de óleo 15W40 no estoque.", acao: "Pedir peças" },
];

export const EQUIPE = [
  { nome: "Adilson Prates", agora: "Box 1, troca de embreagem", horas: 41 },
  { nome: "Jéssica Moura", agora: "Livre até a peça chegar", horas: 30 },
  { nome: "Marcos Yamada", agora: "Box 3, alternador", horas: 24 },
  { nome: "Caio Bittencourt", agora: "Box 4, alinhamento", horas: 19 },
];
