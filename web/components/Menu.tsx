"use client";

// Secoes do painel, filtros e tema: barra lateral no computador, gaveta (menu ☰) no celular.
import { useEffect, useRef, type ReactNode } from "react";
import { ABAS, type Aba } from "../lib/endereco.ts";
import { PREFERENCIAS, type Preferencia } from "../lib/tema.ts";
import Icone, { type NomeDoIcone } from "./Icone.tsx";
import { useTema } from "./Tema.tsx";
import { usePresenca } from "./usePresenca.ts";

const ICONES: Record<Aba, NomeDoIcone> = {
  mapa: "mapa", comparativo: "barras", lacunas: "lacunas", sobre: "info",
};
// nomes curtos, que cabem na barra
const CURTOS: Record<Aba, string> = { mapa: "Mapa", comparativo: "Comparar", lacunas: "Lacunas", sobre: "Dados" };
const PROXIMA: Record<Preferencia, Preferencia> = { auto: "claro", claro: "escuro", escuro: "auto" };

/** Botao ☰ que abre o menu no celular; escondido em telas largas. */
export function BotaoDoMenu({ aoAbrir }: { aoAbrir: () => void }) {
  return (
    <button type="button" className="botao-menu" onClick={aoAbrir} aria-label="Abrir o menu" title="Menu">
      <Icone nome="menu" />
    </button>
  );
}

export default function Menu({
  aba, gaveta, aberta, filtrosAbertos, filtrosAtivos, extras, aoAlternarFiltros, aoAbrir, aoFechar,
}: {
  aba: Aba;
  gaveta: boolean; // true no celular
  aberta: boolean; // so vale para a gaveta
  filtrosAbertos: boolean;
  filtrosAtivos: number;
  extras: ReactNode; // acoes que no celular ficam dentro do menu
  aoAlternarFiltros: () => void;
  aoAbrir: (aba: Aba) => void;
  aoFechar: () => void;
}) {
  const { tema, preferencia, escolher } = useTema();
  const proxima = PROXIMA[preferencia];
  const caixa = useRef<HTMLElement>(null);
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  const presenca = usePresenca(gaveta && aberta ? true : null);
  const saindo = presenca.saindo ? " saindo" : "";

  // gaveta aberta: foco vai para dentro, Esc fecha e o foco volta de onde veio
  useEffect(() => {
    if (!gaveta || !aberta) return;
    const anterior = document.activeElement as HTMLElement | null;
    caixa.current?.querySelector("button")?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && fechar.current();
    window.addEventListener("keydown", tecla);
    return () => {
      window.removeEventListener("keydown", tecla);
      anterior?.focus();
    };
  }, [gaveta, aberta]);

  if (gaveta && !presenca.valor) return null;

  return (
    <>
      {gaveta && <div className={`fundo-da-gaveta${saindo}`} onClick={aoFechar} />}
      <nav className={gaveta ? `menu${saindo}` : "menu"} aria-label="Menu principal" ref={caixa}>
        {gaveta && (
          <>
            <p className="titulo">Sites de telefonia móvel no Brasil</p>
            <button type="button" onClick={aoFechar}>
              <Icone nome="recolher" />
              <span>Fechar</span>
            </button>
          </>
        )}
        <button type="button" onClick={aoAlternarFiltros} aria-expanded={filtrosAbertos} aria-controls="filtros"
          disabled={aba === "sobre"} title={filtrosAbertos ? "Fechar os filtros" : "Abrir os filtros"}>
          <Icone nome="filtro" />
          <span>Filtros</span>
          {filtrosAtivos > 0 && <b className="contador" aria-label={`${filtrosAtivos} em uso`}>{filtrosAtivos}</b>}
        </button>
        {(Object.keys(ABAS) as Aba[]).map((a) => (
          <button key={a} type="button" aria-current={aba === a ? "page" : undefined} title={ABAS[a]}
            onClick={() => aoAbrir(a)}>
            <Icone nome={ICONES[a]} />
            <span>{gaveta ? ABAS[a] : CURTOS[a]}</span>
          </button>
        ))}
        <button type="button" className="botao-tema" onClick={() => escolher(proxima)}
          title={`Tema: ${PREFERENCIAS[preferencia]}. Clique para ${PREFERENCIAS[proxima]}`}>
          <Icone nome={preferencia === "auto" ? "automatico" : tema === "escuro" ? "lua" : "sol"} />
          <span>
            {gaveta ? `Tema: ${PREFERENCIAS[preferencia]}`
              : preferencia === "auto" ? "Auto" : PREFERENCIAS[preferencia]}
          </span>
        </button>
        {gaveta && extras}
      </nav>
    </>
  );
}
