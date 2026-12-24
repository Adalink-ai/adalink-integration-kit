/// <reference lib="dom" />
import { AlertDialog } from "@astryxdesign/core/AlertDialog";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Drawer, DrawerHeader } from "@astryxdesign/core/Drawer";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { Link } from "@astryxdesign/core/Link";
import { NumberInput } from "@astryxdesign/core/NumberInput";
import { Pagination } from "@astryxdesign/core/Pagination";
import { ProgressBar } from "@astryxdesign/core/ProgressBar";
import { RadioList, RadioListItem } from "@astryxdesign/core/RadioList";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Selector } from "@astryxdesign/core/Selector";
import { Skeleton } from "@astryxdesign/core/Skeleton";
import { Spinner } from "@astryxdesign/core/Spinner";
import { StatusDot } from "@astryxdesign/core/StatusDot";
import { Switch } from "@astryxdesign/core/Switch";
import { Table } from "@astryxdesign/core/Table";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { TextInput } from "@astryxdesign/core/TextInput";
import type { DefinedTheme } from "@astryxdesign/core/theme";
import { useToast } from "@astryxdesign/core/Toast";
import { Token } from "@astryxdesign/core/Token";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { VStack } from "@astryxdesign/core/VStack";
import { type ComponentType, type ReactNode, type SVGProps, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { contraste, corEmHex } from "./cor";
import "./design-system.css";
import { type Marca, type Modo, Provedores } from "./prototipo";

export interface PecaDoProduto {
  nome: string;
  uso: string;
  peca: ReactNode;
}
export interface DesignSystem {
  marca: Marca;
  tema: DefinedTheme;
  icones: Record<string, ComponentType<SVGProps<SVGSVGElement>>>;
  figuras: PecaDoProduto[];
  pecas: PecaDoProduto[];
}

const SECOES = [
  ["direcao", "Direção"],
  ["cores", "Cores"],
  ["letras", "Letras"],
  ["medidas", "Medidas e cantos"],
  ["icones", "Ícones"],
  ["botoes", "Botões"],
  ["campos", "Campos"],
  ["selecao", "Escolhas"],
  ["dados", "Dados e situação"],
  ["avisos", "Avisos e janelas"],
  ["navegacao", "Navegação"],
  ["estados", "Vazio, carregando e erro"],
  ["movimento", "Movimento"],
  ["figuras", "Figuras"],
  ["produto", "Peças do produto"],
] as const;

/** [variável, para que serve, variável do fundo ou do texto usada no contraste, contraste mínimo] */
const CORES: [string, string, string | null, number][] = [
  ["--color-background-body", "Fundo da página", "--color-text-primary", 4.5],
  ["--color-background-surface", "Fundo de tabelas, janelas e campos", "--color-text-primary", 4.5],
  ["--color-background-muted", "Fundo discreto, linha sob o ponteiro", "--color-text-primary", 4.5],
  ["--color-text-primary", "Texto principal", "--color-background-body", 4.5],
  ["--color-text-secondary", "Texto de apoio", "--color-background-body", 4.5],
  ["--color-accent", "Ação principal e item escolhido", "--color-on-accent", 4.5],
  ["--color-text-accent", "Links", "--color-background-body", 4.5],
  ["--color-border", "Divisões", null, 0],
  ["--color-border-control", "Contorno de campos", "--color-background-surface", 3],
  ["--color-success", "Deu certo", "--color-on-success", 4.5],
  ["--color-warning", "Precisa de atenção", "--color-on-warning", 4.5],
  ["--color-error", "Erro e atraso", "--color-on-error", 4.5],
  ["--color-text-error", "Texto de erro", "--color-background-body", 4.5],
];

const LETRAS = [
  ["heading-1", "Título da tela"],
  ["heading-2", "Título de parte da tela"],
  ["heading-3", "Título de bloco"],
  ["heading-4", "Título de item"],
  ["large", "Texto em destaque"],
  ["body", "Texto do app"],
  ["label", "Nome de campo e coluna"],
  ["supporting", "Texto de apoio"],
] as const;

function Secao({ id, texto, children }: { id: (typeof SECOES)[number][0]; texto: string; children: ReactNode }) {
  return (
    <section id={id} className="ds-secao">
      <Heading level={2}>{SECOES.find(([s]) => s === id)![1]}</Heading>
      <Text as="p" color="secondary" className="ds-texto">
        {texto}
      </Text>
      {children}
    </section>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="ds-bloco">
      <Heading level={3}>{titulo}</Heading>
      {children}
    </div>
  );
}

/** Lê do próprio navegador o valor das variáveis nos dois modos, para a página nunca divergir do tema. */
function LeitorDeCores({ aoLer }: { aoLer: (cores: Record<string, string>) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const nomes = [...new Set(CORES.flatMap(([a, , b]) => (b ? [a, b] : [a])))];
    const lidas: Record<string, string> = {};
    for (const nome of nomes) {
      ref.current!.style.color = `var(${nome})`;
      lidas[nome] = getComputedStyle(ref.current!).color;
    }
    aoLer(lidas);
  }, [aoLer]);
  return <span ref={ref} hidden />;
}

function Cor({ valor }: { valor: string | undefined }) {
  return (
    <span className="ds-cor">
      <span className="ds-amostra" style={{ background: valor }} />
      <code>{valor ? corEmHex(valor) : ""}</code>
    </span>
  );
}

function Cores({ tema }: { tema: DefinedTheme }) {
  const [claro, setClaro] = useState<Record<string, string>>({});
  const [escuro, setEscuro] = useState<Record<string, string>>({});
  const medir = (cores: Record<string, string>, a: string, b: string | null, minimo: number) => {
    if (!b || !cores[a] || !cores[b]) return "";
    const razao = contraste(cores[a], cores[b]);
    return `${razao.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}${razao < minimo ? " (abaixo do mínimo)" : ""}`;
  };
  return (
    <div className="ds-bloco ds-rolagem">
      <Provedores tema={tema} modo="light">
        <LeitorDeCores aoLer={setClaro} />
      </Provedores>
      <Provedores tema={tema} modo="dark">
        <LeitorDeCores aoLer={setEscuro} />
      </Provedores>
      <table className="ds-tabela">
        <thead>
          <tr>
            <th>Uso</th>
            <th>Variável</th>
            <th>Claro</th>
            <th>Contraste</th>
            <th>Escuro</th>
            <th>Contraste</th>
          </tr>
        </thead>
        <tbody>
          {CORES.map(([nome, uso, par, minimo]) => (
            <tr key={nome}>
              <td>{uso}</td>
              <td><code>{nome}</code></td>
              <td><Cor valor={claro[nome]} /></td>
              <td>{medir(claro, nome, par, minimo)}</td>
              <td><Cor valor={escuro[nome]} /></td>
              <td>{medir(escuro, nome, par, minimo)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Letras({ frase }: { frase: string }) {
  const ref = useRef<HTMLTableSectionElement>(null);
  const [lidas, setLidas] = useState<string[]>([]);
  const [familia, setFamilia] = useState("");
  useEffect(() => {
    const itens = [...ref.current!.querySelectorAll<HTMLElement>("[data-letra]")];
    setLidas(
      itens.map((el) => {
        const e = getComputedStyle(el);
        return `${Number.parseFloat(e.fontSize)} px, linha ${Math.round(Number.parseFloat(e.lineHeight))} px, peso ${e.fontWeight}`;
      }),
    );
    setFamilia(getComputedStyle(itens[0]!).fontFamily.split(",")[0]!.replace(/["']| Variable/g, ""));
  }, []);
  return (
    <>
      <Bloco titulo={familia}>
        <Text type="large">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz áàâãéêíóôõúç 0123456789 R$ 1.284,50</Text>
      </Bloco>
      <div className="ds-bloco ds-rolagem">
        <table className="ds-tabela">
          <tbody ref={ref}>
            {LETRAS.map(([nome, uso], i) => (
              <tr key={nome}>
                <td style={{ width: 200 }}>{uso}</td>
                <td>
                  <span
                    data-letra
                    style={{
                      fontFamily: `var(--font-family-${nome.startsWith("heading") ? "heading" : "body"})`,
                      fontSize: `var(--text-${nome}-size)`,
                      lineHeight: `var(--text-${nome}-leading)`,
                      fontWeight: `var(--text-${nome}-weight)` as never,
                    }}
                  >
                    {frase}
                  </span>
                </td>
                <td style={{ width: 230 }}><code>{lidas[i]}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Medidas() {
  return (
    <>
      <Bloco titulo="Espaço">
        <table className="ds-tabela">
          <tbody>
            {["1", "2", "3", "4", "6", "8", "12"].map((n) => (
              <tr key={n}>
                <td style={{ width: 180 }}><code>--spacing-{n}</code></td>
                <td><div className="ds-medida" style={{ width: `var(--spacing-${n})` }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Bloco>
      <Bloco titulo="Cantos">
        <div className="ds-fileira">
          {[["inner", "Selo, amostra"], ["element", "Botão, campo"], ["container", "Cartão, janela"], ["full", "Pessoa, ponto"]].map(([n, uso]) => (
            <div key={n} className="ds-com-legenda">
              <div className="ds-canto" style={{ borderRadius: `var(--radius-${n})` }} />
              {uso}
            </div>
          ))}
        </div>
      </Bloco>
      <Bloco titulo="Sombra">
        <div className="ds-fileira">
          {[["low", "Menu preso à tela"], ["med", "Menu aberto"], ["high", "Janela"]].map(([n, uso]) => (
            <div key={n} className="ds-com-legenda">
              <div className="ds-canto" style={{ borderColor: "transparent", boxShadow: `var(--shadow-${n})` }} />
              {uso}
            </div>
          ))}
        </div>
      </Bloco>
    </>
  );
}

function Botoes() {
  const tipos = [["primary", "Salvar"], ["secondary", "Editar"], ["ghost", "Cancelar"], ["destructive", "Excluir"]] as const;
  return (
    <>
      <div className="ds-bloco ds-rolagem">
        <table className="ds-tabela">
          <thead>
            <tr><th>Uso</th><th>Normal</th><th>Pequeno</th><th>Grande</th><th>Enviando</th><th>Indisponível</th></tr>
          </thead>
          <tbody>
            {tipos.map(([variante, nome], i) => (
              <tr key={variante}>
                <td>{["Ação principal, uma por tela", "Outras ações", "Desistir ou ação discreta", "Apaga, sempre com confirmação"][i]}</td>
                <td><Button variant={variante} label={nome} /></td>
                <td><Button variant={variante} label={nome} size="sm" /></td>
                <td><Button variant={variante} label={nome} size="lg" /></td>
                <td><Button variant={variante} label={nome} isLoading /></td>
                <td><Button variant={variante} label={nome} isDisabled /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Bloco titulo="Só ícone, menu e link">
        <div className="ds-fileira">
          <Tooltip content="Buscar"><IconButton label="Buscar" icon={<Icon icon="search" />} /></Tooltip>
          <DropdownMenu
            button={{ label: "Mais ações" }}
            items={[{ label: "Duplicar", onClick: () => {} }, { label: "Arquivar", onClick: () => {} }]}
          />
          <Link href="#botoes">Ver histórico</Link>
        </div>
      </Bloco>
    </>
  );
}

function Campos() {
  const [texto, setTexto] = useState("Marina Queiroz");
  const [vazio, setVazio] = useState("");
  const [data, setData] = useState<string | undefined>("2026-07-16");
  const [numero, setNumero] = useState<number | null>(12);
  const [opcao, setOpcao] = useState<string | null>("Mensal");
  const [observacao, setObservacao] = useState("Entregar na portaria, falar com Rubens.");
  return (
    <div className="ds-bloco ds-campos">
      <TextInput label="Preenchido" value={texto} onChange={setTexto} />
      <TextInput label="Vazio, com ajuda" description="Como aparece no contrato" placeholder="Nome completo" value={vazio} onChange={setVazio} />
      <TextInput label="Com erro" value="marina@" onChange={() => {}} status={{ type: "error", message: "Falta o endereço depois do @." }} />
      <TextInput label="Indisponível" value="Preenchido pelo sistema" isDisabled />
      <TextInput label="Buscar" type="search" startIcon="search" placeholder="Nome ou número" value={vazio} onChange={setVazio} hasClear />
      <Selector label="Lista" options={["Semanal", "Mensal", "Anual"]} value={opcao ?? undefined} onChange={setOpcao} />
      <DateInput label="Data" value={data as never} onChange={setData as never} />
      <NumberInput label="Número" value={numero as never} onChange={setNumero as never} />
      <TextArea label="Texto longo" value={observacao} onChange={setObservacao} />
    </div>
  );
}

function Escolhas() {
  const [marcado, setMarcado] = useState(true);
  const [ligado, setLigado] = useState(true);
  const [um, setUm] = useState("email");
  const [visao, setVisao] = useState("lista");
  return (
    <div className="ds-bloco ds-campos">
      <VStack gap={3}>
        <CheckboxInput label="Marcado" value={marcado} onChange={setMarcado} />
        <CheckboxInput label="Desmarcado" value={!marcado} onChange={(v) => setMarcado(!v)} />
        <CheckboxInput label="Indisponível" value={false} isDisabled />
      </VStack>
      <VStack gap={3}>
        <Switch label="Ligado" value={ligado} onChange={setLigado} />
        <Switch label="Desligado" value={!ligado} onChange={(v) => setLigado(!v)} />
      </VStack>
      <RadioList label="Uma opção" value={um} onChange={(v: string | null) => setUm(v ?? "email")}>
        <RadioListItem value="email" label="Por e-mail" />
        <RadioListItem value="whatsapp" label="Por WhatsApp" />
      </RadioList>
      <SegmentedControl label="Modo de ver" value={visao} onChange={setVisao}>
        <SegmentedControlItem value="lista" label="Lista" />
        <SegmentedControlItem value="quadro" label="Quadro" />
      </SegmentedControl>
    </div>
  );
}

function Dados() {
  const linhas = [
    { id: "1", nome: "Marina Queiroz", situacao: "Em dia", ponto: "success", valor: "R$ 1.284,50" },
    { id: "2", nome: "Transportes Ibirá", situacao: "Vence hoje", ponto: "warning", valor: "R$ 640,00" },
    { id: "3", nome: "Clínica Santa Rosa", situacao: "Atrasado", ponto: "error", valor: "R$ 9.310,75" },
  ];
  return (
    <>
      <Bloco titulo="Tabela">
        <Table
          data={linhas}
          idKey="id"
          hasHover
          columns={[
            { key: "nome", header: "Nome", renderCell: (l) => <Link href="#dados">{l.nome}</Link> },
            {
              key: "situacao",
              header: "Situação",
              renderCell: (l) => (
                <HStack gap={2} align="center">
                  <StatusDot variant={l.ponto as "success"} label="" aria-hidden />
                  <Text>{l.situacao}</Text>
                </HStack>
              ),
            },
            { key: "valor", header: "Valor", align: "end", renderCell: (l) => <Text hasTabularNumbers>{l.valor}</Text> },
          ]}
        />
      </Bloco>
      <Bloco titulo="Situação, marcador, pessoa e progresso">
        <div className="ds-fileira">
          <Badge label="Rascunho" />
          <Badge variant="success" label="Pago" />
          <Badge variant="warning" label="Vence hoje" />
          <Badge variant="error" label="Atrasado" />
          <Token label="São Paulo" onRemove={() => {}} />
          <Avatar name="Marina Queiroz" />
          <div style={{ width: 220 }}><ProgressBar label="Etapas concluídas" value={64} hasValueLabel /></div>
        </div>
      </Bloco>
      <Bloco titulo="Cartão">
        <Card maxWidth={360}>
          <VStack gap={2}>
            <Heading level={4}>Contrato 2026/118</Heading>
            <Text color="secondary">Um cartão guarda uma coisa só. Conjunto de itens iguais vai em tabela ou lista.</Text>
          </VStack>
        </Card>
      </Bloco>
    </>
  );
}

function Avisos() {
  const avisar = useToast();
  const [aberta, setAberta] = useState<"janela" | "gaveta" | "confirmar" | null>(null);
  const trocar = (qual: typeof aberta) => (abrir: boolean) => setAberta(abrir ? qual : null);
  return (
    <>
      <div className="ds-bloco">
        <VStack gap={3}>
          <Banner status="info" title="O fechamento do mês começa na sexta" />
          <Banner status="success" title="Importação concluída" description="312 linhas entraram e nenhuma ficou de fora." />
          <Banner status="warning" title="Três cadastros sem CPF" endContent={<Button size="sm" label="Completar" />} />
          <Banner status="error" title="Não foi possível salvar" description="A internet caiu. O texto continua aqui." endContent={<Button size="sm" label="Tentar de novo" />} />
        </VStack>
      </div>
      <Bloco titulo="Abra para ver">
        <div className="ds-fileira">
          <Button label="Aviso rápido" onClick={() => avisar({ body: "Cadastro salvo." })} />
          <Button label="Janela" onClick={() => setAberta("janela")} />
          <Button label="Painel lateral" onClick={() => setAberta("gaveta")} />
          <Button label="Confirmar exclusão" onClick={() => setAberta("confirmar")} />
        </div>
      </Bloco>
      <Dialog isOpen={aberta === "janela"} onOpenChange={trocar("janela")}>
        <DialogHeader title="Convidar pessoa" onOpenChange={trocar("janela")} />
        <VStack gap={4} padding={4}>
          <TextInput label="E-mail" value="" onChange={() => {}} placeholder="nome@empresa.com.br" />
          <HStack gap={2} justify="end">
            <Button variant="ghost" label="Cancelar" onClick={() => setAberta(null)} />
            <Button variant="primary" label="Enviar convite" onClick={() => setAberta(null)} />
          </HStack>
        </VStack>
      </Dialog>
      <Drawer isOpen={aberta === "gaveta"} onOpenChange={trocar("gaveta")} label="Detalhe">
        <DrawerHeader title="Detalhe" />
        <VStack padding={4}><Text>Mostra um item sem tirar a pessoa da lista.</Text></VStack>
      </Drawer>
      <AlertDialog
        isOpen={aberta === "confirmar"}
        onOpenChange={trocar("confirmar")}
        title="Excluir o contrato 2026/118?"
        description="Os três anexos vão junto. Não dá para desfazer."
        actionLabel="Excluir contrato"
        cancelLabel="Manter"
        onAction={() => setAberta(null)}
      />
    </>
  );
}

function Navegacao() {
  const [aba, setAba] = useState("dados");
  const [pagina, setPagina] = useState(2);
  return (
    <div className="ds-bloco ds-duas">
      <TabList value={aba} onChange={setAba}>
        <Tab value="dados" label="Dados" />
        <Tab value="anexos" label="Anexos" endContent={<Badge label="3" />} />
        <Tab value="historico" label="Histórico" />
      </TabList>
      <Pagination page={pagina} onChange={setPagina} totalItems={86} pageSize={20} />
    </div>
  );
}

function Movimento() {
  const ref = useRef<HTMLDivElement>(null);
  const [andou, setAndou] = useState(false);
  const [lidas, setLidas] = useState<string[]>([]);
  const itens = [
    ["fast", "standard", "Troca de cor em botão, linha e campo"],
    ["medium", "entrance", "Menu, painel e janela abrindo"],
    ["slow", "move", "Item que muda de lugar"],
  ] as const;
  useEffect(() => {
    const e = getComputedStyle(ref.current!);
    setLidas(itens.map(([d]) => e.getPropertyValue(`--duration-${d}`)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="ds-bloco" ref={ref}>
      <Button label="Mover" onClick={() => setAndou(!andou)} />
      <table className="ds-tabela" style={{ marginBlockStart: 16 }}>
        <tbody>
          {itens.map(([duracao, curva, uso], i) => (
            <tr key={duracao}>
              <td style={{ width: 280 }}>{uso}</td>
              <td style={{ width: 90 }}><code>{lidas[i]}</code></td>
              <td>
                <div className="ds-pista" data-andou={andou ? "sim" : "nao"}>
                  <span style={{ transitionDuration: `var(--duration-${duracao})`, transitionTimingFunction: `var(--ease-${curva})` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Pecas = ({ pecas }: { pecas: PecaDoProduto[] }) =>
  pecas.map((p) => (
    <Bloco key={p.nome} titulo={p.nome}>
      <Text as="p" color="secondary" className="ds-texto" style={{ marginBlockEnd: 16 }}>{p.uso}</Text>
      {p.peca}
    </Bloco>
  ));

function Pagina({ marca, tema, icones, figuras, pecas }: DesignSystem) {
  const [modo, setModo] = useState<Modo>(window.location.hash.includes("dark") ? "dark" : "light");
  return (
    <Provedores tema={tema} modo={modo}>
      <div className="ds">
        <nav className="ds-indice" aria-label="Partes do design system">
          <Heading level={2} accessibilityLevel={2}>{marca.nome}</Heading>
          <ul>
            {SECOES.map(([id, nome]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(id)?.scrollIntoView();
                  }}
                >
                  {nome}
                </a>
              </li>
            ))}
          </ul>
          <Switch label="Modo escuro" value={modo === "dark"} onChange={(v) => setModo(v ? "dark" : "light")} />
        </nav>
        <main className="ds-corpo">
          <section id="direcao" className="ds-secao">
            <Heading level={1}>{marca.frase}</Heading>
            <Text as="p" type="large" weight="normal" className="ds-texto">{marca.conceito}</Text>
            <dl className="ds-porques">
              <div><dt>O que marca o produto</dt><dd>{marca.assinatura}</dd></div>
              {marca.porques.map((p) => (
                <div key={p.decisao}><dt>{p.decisao}</dt><dd>{p.motivo}</dd></div>
              ))}
            </dl>
          </section>
          <Secao id="cores" texto="Cada cor tem um uso. O contraste é medido nesta página: texto precisa de 4,5 e contorno de campo, de 3.">
            <Cores tema={tema} />
          </Secao>
          <Secao id="letras" texto="Uma escala fixa. Nenhuma tela usa tamanho fora desta lista."><Letras frase={marca.frase} /></Secao>
          <Secao id="medidas" texto="Distâncias, cantos e sombras saem destas variáveis."><Medidas /></Secao>
          <Secao id="icones" texto="Um conjunto só, traço único, na cor do texto ao lado. Ícone sozinho sempre tem nome.">
            <div className="ds-bloco ds-fileira">
              {Object.entries(icones).map(([nome, Desenho]) => (
                <div key={nome} className="ds-com-legenda" style={{ width: 104 }}>
                  <Icon icon={Desenho} />
                  {nome}
                </div>
              ))}
            </div>
          </Secao>
          <Secao id="botoes" texto="O nome do botão diz o que acontece. Passe o ponteiro, clique e use Tab para ver os outros estados."><Botoes /></Secao>
          <Secao id="campos" texto="O nome fica sempre visível. O erro diz o que falta, embaixo do campo."><Campos /></Secao>
          <Secao id="selecao" texto="Caixa para várias opções, círculo para uma, chave para ligar na hora."><Escolhas /></Secao>
          <Secao id="dados" texto="Número alinhado à direita, com algarismos da mesma largura. Situação tem sempre nome, nunca só a cor."><Dados /></Secao>
          <Secao id="avisos" texto="Faixa para o que continua valendo, aviso rápido para o que acabou de acontecer, janela só quando a pessoa precisa decidir."><Avisos /></Secao>
          <Secao id="navegacao" texto="Abas dividem um mesmo item. Páginas dividem uma lista longa."><Navegacao /></Secao>
          <Secao id="estados" texto="Toda parte que busca dados tem estes três estados, além do cheio.">
            <div className="ds-bloco ds-duas">
              <EmptyState headingLevel={3} title="Nenhum contrato ainda" description="Os contratos assinados aparecem aqui." actions={<Button variant="primary" label="Criar contrato" />} />
              <VStack gap={2}>
                <Skeleton height={20} width="60%" />
                <Skeleton height={20} index={1} />
                <Skeleton height={20} width="80%" index={2} />
                <HStack gap={2} align="center"><Spinner size="sm" /><Text color="secondary">Buscando contratos</Text></HStack>
              </VStack>
            </div>
          </Secao>
          <Secao id="movimento" texto="Movimento só responde a uma ação. Com movimento reduzido no aparelho, a mudança é direta."><Movimento /></Secao>
          <Secao id="figuras" texto="Figuras em linha, desenhadas com as cores do tema. No máximo uma por tela."><Pecas pecas={figuras} /></Secao>
          <Secao id="produto" texto="O que só este produto tem."><Pecas pecas={pecas} /></Secao>
        </main>
      </div>
    </Provedores>
  );
}

export function abrirDesignSystem(dados: DesignSystem): void {
  document.title = `${dados.marca.nome}: design system`;
  createRoot(document.getElementById("raiz")!).render(<Pagina {...dados} />);
}
