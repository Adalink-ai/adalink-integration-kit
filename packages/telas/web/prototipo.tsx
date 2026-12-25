/// <reference lib="dom" />
import { InternationalizationProvider } from "@astryxdesign/core/i18n";
import ptBR from "@astryxdesign/core/locales/pt-BR.generated.js";
import { Theme } from "@astryxdesign/core/theme";
import type { DefinedTheme } from "@astryxdesign/core/theme";
import { type ComponentType, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./prototipo.css";

export type Modo = "light" | "dark";
export interface Tela {
  id: string;
  titulo: string;
  estados: Record<string, ComponentType>;
}
export interface Marca {
  nome: string;
  frase: string;
  conceito: string;
  assinatura: string;
  porques: { decisao: string; motivo: string }[];
}

declare global {
  interface Window {
    __telas?: { id: string; estados: string[] }[];
    __fonte?: string;
  }
}

// O arquivo inteiro, guardado antes de abrir: serve para mostrar a tela num quadro próprio.
const FONTE = window.__fonte ?? "";

interface Rota {
  tela: string;
  estado: string;
  modo: Modo;
  so: boolean;
}

function lerRota(telas: Tela[], texto: string): Rota {
  const [tela, estado, modo, so] = decodeURI(texto).replace(/^#/, "").split("/");
  const achada = telas.find((t) => t.id === tela) ?? telas[0]!;
  const estados = Object.keys(achada.estados);
  return {
    tela: achada.id,
    estado: estado && estados.includes(estado) ? estado : estados[0]!,
    modo: modo === "dark" ? "dark" : "light",
    so: so === "so",
  };
}

const escrever = (r: Rota) => `${r.tela}/${r.estado}/${r.modo}${r.so ? "/so" : ""}`;

/** Troca de tela dentro do protótipo: `ir("pedidos")` ou `ir("pedidos", "vazio")`. */
export function ir(tela: string, estado?: string): void {
  window.dispatchEvent(new CustomEvent("telas:ir", { detail: { tela, estado } }));
}

export function Provedores({
  tema,
  modo,
  children,
}: {
  tema: DefinedTheme;
  modo: Modo;
  children: React.ReactNode;
}) {
  return (
    <InternationalizationProvider locale="pt-BR" messages={{ "pt-BR": ptBR }}>
      <Theme theme={tema} mode={modo}>
        {children}
      </Theme>
    </InternationalizationProvider>
  );
}

function SoATela({ telas, tema, inicial }: { telas: Tela[]; tema: DefinedTheme; inicial: Rota }) {
  const [rota, setRota] = useState(inicial);
  const emQuadro = window.parent !== window && document.documentElement.dataset.quadro != null;

  useEffect(() => {
    const aoIr = (e: Event) => {
      const { tela, estado } = (e as CustomEvent<{ tela: string; estado?: string }>).detail;
      const nova = { ...lerRota(telas, `${tela}/${estado ?? ""}/${rota.modo}`), so: true };
      setRota(nova);
      if (emQuadro) window.parent.postMessage({ telas: escrever(nova) }, "*");
      else window.location.hash = escrever(nova);
    };
    const aoMudar = () => setRota(lerRota(telas, window.location.hash));
    const aoReceber = (e: MessageEvent) => {
      const texto = (e.data as { mostrar?: string } | null)?.mostrar;
      if (typeof texto === "string") setRota({ ...lerRota(telas, texto), so: true });
    };
    window.addEventListener("telas:ir", aoIr);
    window.addEventListener("message", aoReceber);
    if (emQuadro) window.parent.postMessage({ telasPronto: true }, "*");
    else window.addEventListener("hashchange", aoMudar);
    return () => {
      window.removeEventListener("telas:ir", aoIr);
      window.removeEventListener("message", aoReceber);
      window.removeEventListener("hashchange", aoMudar);
    };
  }, [telas, rota.modo, emQuadro]);

  const Conteudo = telas.find((t) => t.id === rota.tela)!.estados[rota.estado]!;
  return (
    <Provedores tema={tema} modo={rota.modo}>
      <div className="tela-chao">
        <Conteudo key={`${rota.tela}/${rota.estado}`} />
      </div>
    </Provedores>
  );
}

function Bancada({ telas, marca, inicial }: { telas: Tela[]; marca: Marca; inicial: Rota }) {
  const [rota, setRota] = useState(inicial);
  const [celular, setCelular] = useState(false);
  const [quadro, setQuadro] = useState<HTMLIFrameElement | null>(null);
  const texto = escrever({ ...rota, so: true });
  // O quadro abre uma vez só; trocar de tela manda mensagem, sem recarregar o arquivo.
  const documento = useMemo(
    () => FONTE.replace(/<html/i, `<html data-quadro="${texto}"`),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    try {
      window.history.replaceState(null, "", `#${escrever(rota)}`);
    } catch {
      // Dentro do chat a página abre isolada e o navegador não deixa trocar o endereço; o resto funciona igual.
    }
    quadro?.contentWindow?.postMessage({ mostrar: texto }, "*");
  }, [quadro, rota, texto]);

  useEffect(() => {
    const aoReceber = (e: MessageEvent) => {
      if (e.source !== quadro?.contentWindow) return;
      const dado = e.data as { telas?: string; telasPronto?: boolean } | null;
      if (dado?.telasPronto) quadro?.contentWindow?.postMessage({ mostrar: texto }, "*");
      const nova = dado?.telas;
      if (typeof nova === "string") setRota({ ...lerRota(telas, nova), so: false });
    };
    window.addEventListener("message", aoReceber);
    return () => window.removeEventListener("message", aoReceber);
  }, [quadro, telas, texto]);

  const tela = telas.find((t) => t.id === rota.tela)!;
  return (
    <div className="bancada" data-modo={rota.modo}>
      <div className="bancada-barra" role="toolbar" aria-label="Controles do protótipo">
        <strong>{marca.nome}</strong>
        <label>
          Tela
          <select value={rota.tela} onChange={(e) => setRota({ ...lerRota(telas, e.target.value), modo: rota.modo })}>
            {telas.map((t) => (
              <option key={t.id} value={t.id}>
                {t.titulo}
              </option>
            ))}
          </select>
        </label>
        <label>
          Estado
          <select value={rota.estado} onChange={(e) => setRota({ ...rota, estado: e.target.value })}>
            {Object.keys(tela.estados).map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => setRota({ ...rota, modo: rota.modo === "dark" ? "light" : "dark" })}>
          {rota.modo === "dark" ? "Ver no claro" : "Ver no escuro"}
        </button>
        <button type="button" aria-pressed={celular} onClick={() => setCelular(!celular)}>
          {celular ? "Ver no computador" : "Ver no celular"}
        </button>
      </div>
      <iframe
        ref={setQuadro}
        title={`${tela.titulo}, ${rota.estado}`}
        srcDoc={documento}
        className={celular ? "bancada-quadro celular" : "bancada-quadro"}
      />
    </div>
  );
}

export function abrirPrototipo({ telas, tema, marca }: { telas: Tela[]; tema: DefinedTheme; marca: Marca }): void {
  window.__telas = telas.map((t) => ({ id: t.id, estados: Object.keys(t.estados) }));
  const quadro = document.documentElement.dataset.quadro;
  const inicial = lerRota(telas, quadro ?? window.location.hash);
  document.title = `${marca.nome}: telas`;
  createRoot(document.getElementById("raiz")!).render(
    inicial.so ? (
      <SoATela telas={telas} tema={tema} inicial={inicial} />
    ) : (
      <Bancada telas={telas} marca={marca} inicial={inicial} />
    ),
  );
}
