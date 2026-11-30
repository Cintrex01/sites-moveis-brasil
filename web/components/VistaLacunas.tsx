"use client";

import { useEffect, useState } from "react";
import { LACUNAS, SINAL_DA_LACUNA, type Lacunas, type TipoLacuna } from "../lib/analise.ts";
import { SINAIS } from "../lib/cobertura.ts";
import type { Municipio } from "../lib/filtro.ts";
import { formatarInteiro, formatarPercentual } from "../lib/visual.ts";
import { useTabelasEmpilhaveis } from "./useTabelasEmpilhaveis.ts";

const PAGINA = 100;

const EXPLICACAO: Record<TipoLacuna, string> = {
  sem5g: "Municípios sem site 5G das operadoras consideradas.",
  sem4g: "Municípios sem site 4G das operadoras consideradas.",
  semSinal5g: "Municípios com moradores fora da cobertura 5G estimada, do maior número para o menor.",
  semSinal4g: "Municípios com moradores fora da cobertura 4G estimada, do maior número para o menor.",
  umaOperadora: "Municípios com sites de uma única operadora. Com operadoras marcadas, mostra onde a única é uma delas.",
  semSite: "Municípios sem site das operadoras consideradas.",
  habitantes: "Municípios com site, dos com mais habitantes por site para os com menos.",
};

export default function VistaLacunas({
  operadoras, municipios, lacunas, tipo, periodo, marcadas, aoMudarTipo, aoAbrir,
}: {
  periodo: string;
  marcadas: string[];
  operadoras: string[];
  municipios: Municipio[];
  lacunas: Lacunas;
  tipo: TipoLacuna;
  aoMudarTipo: (tipo: TipoLacuna) => void;
  aoAbrir: (codigo: string) => void;
}) {
  const [limite, setLimite] = useState(PAGINA);
  const bloco = useTabelasEmpilhaveis<HTMLElement>();
  useEffect(() => setLimite(PAGINA), [lacunas]);
  const { linhas } = lacunas;
  const sinal = SINAL_DA_LACUNA[tipo];
  const porSinal = tipo === "semSinal5g" || tipo === "semSinal4g";
  const nomeDoSinal = sinal === "Todas" ? "qualquer tecnologia" : sinal;

  return (
    <section ref={bloco}>
      <div className="grupo" role="group" aria-label="Tipo de lacuna">
        {(Object.keys(LACUNAS) as TipoLacuna[]).map((t) => (
          <button key={t} type="button" aria-pressed={tipo === t} onClick={() => aoMudarTipo(t)}>
            {LACUNAS[t]}
          </button>
        ))}
      </div>
      <p>{EXPLICACAO[tipo]}</p>
      <p className="ajuda">
        Segue os filtros de local e operadora, não o de tecnologia. Sites são os licenciados na Anatel.
        A cobertura é uma estimativa da Anatel ({periodo.replace("-", "/")}) sobre os moradores do Censo.
        {marcadas.length > 1 && " Com várias operadoras marcadas vale a maior cobertura entre elas, " +
          "então o número sem sinal pode ser menor que o mostrado."}
      </p>
      <p className="resumo">
        <strong>{formatarInteiro(linhas.length)}</strong> de {formatarInteiro(lacunas.municipiosNoFiltro)} municípios
        {porSinal && <> · <strong>{formatarInteiro(lacunas.semSinal)}</strong> moradores sem sinal</>}
        {!porSinal && tipo !== "habitantes" &&
          <> · <strong>{formatarInteiro(lacunas.populacao)}</strong> habitantes nesses municípios</>}
        {(tipo === "sem5g" || tipo === "sem4g") && <> · {formatarInteiro(lacunas.comAlgumSinal)} deles
          têm alguma cobertura {sinal} estimada</>}
      </p>
      {linhas.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Município</th><th>População</th><th>Sites</th><th>Sites 5G</th>
              <th>Habitantes por site</th><th>Cobertos ({nomeDoSinal})</th><th>Moradores sem sinal</th>
              <th className="texto">Operadoras com site</th>
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, limite).map((l) => {
              const m = municipios[l.municipio];
              return (
                <tr key={m.codigo}>
                  <td>
                    <button type="button" className="ligacao" title="Ver no mapa" onClick={() => aoAbrir(m.codigo)}>
                      {m.nome} ({m.uf})
                    </button>
                  </td>
                  <td>{formatarInteiro(m.populacao)}</td>
                  <td>{formatarInteiro(l.sites)}</td>
                  <td>{formatarInteiro(l.sites5g)}</td>
                  <td>{l.habitantesPorSite === null ? "–" : formatarInteiro(l.habitantesPorSite)}</td>
                  <td>{l.cobertura === null ? "sem dado" : formatarPercentual(l.cobertura)}</td>
                  <td>{l.semSinal === null ? "–" : formatarInteiro(l.semSinal)}</td>
                  <td className="texto">{l.operadoras.map((o) => operadoras[o]).join(", ") || "–"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {linhas.length > limite && (
        <button type="button" onClick={() => setLimite((n) => n + PAGINA)}>
          Mostrar mais ({formatarInteiro(linhas.length - limite)} restantes)
        </button>
      )}
    </section>
  );
}
