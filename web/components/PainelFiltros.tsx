"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  FILTROS_INICIAIS,
  GERACOES,
  descreverTecnologia,
  type Filtros,
  type ModoTecnologia,
  type Municipio,
} from "../lib/filtro.ts";
import { corDaOperadora, formatarInteiro } from "../lib/visual.ts";

interface Props {
  operadoras: string[];
  municipios: Municipio[];
  porOperadora: number[];
  filtros: Filtros;
  aoMudar: (mudancas: Partial<Filtros>) => void;
  children?: ReactNode; // aparece acima dos filtros
}

const MODOS: { valor: ModoTecnologia; nome: string }[] = [
  { valor: "contem", nome: "Contém" },
  { valor: "somente", nome: "Somente" },
  { valor: "sem", nome: "Sem" },
];
const TOPS = [0, 50, 100, 500];

const rotulo = (m: Municipio) => `${m.nome} (${m.uf})`;

export default function PainelFiltros({ operadoras, municipios, porOperadora, filtros, aoMudar, children }: Props) {
  const regioes = useMemo(() => [...new Set(municipios.map((m) => m.regiao))].sort(), [municipios]);
  const ufs = useMemo(
    () => [...new Set(municipios.filter((m) => !filtros.regiao || m.regiao === filtros.regiao).map((m) => m.uf))].sort(),
    [municipios, filtros.regiao],
  );
  const opcoes = useMemo(
    () => municipios
      .filter((m) => (!filtros.regiao || m.regiao === filtros.regiao) && (!filtros.uf || m.uf === filtros.uf))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    [municipios, filtros.regiao, filtros.uf],
  );

  const [busca, setBusca] = useState("");
  const [personalizado, setPersonalizado] = useState(false);
  useEffect(() => {
    const m = municipios.find((x) => x.codigo === filtros.municipio);
    setBusca(m ? rotulo(m) : "");
  }, [filtros.municipio, municipios]);

  const alternarOperadora = (i: number) => aoMudar({
    operadoras: filtros.operadoras.includes(i)
      ? filtros.operadoras.filter((x) => x !== i)
      : [...filtros.operadoras, i],
  });

  const outroTop = personalizado || !TOPS.includes(filtros.topN);

  return (
    <aside className="filtros" aria-label="Filtros">
      {children}
      <fieldset>
        <legend>Operadora</legend>
        <ul className="operadoras">
          {operadoras.map((nome, i) => (
            <li key={nome}>
              <label>
                <input type="checkbox" checked={filtros.operadoras.includes(i)} onChange={() => alternarOperadora(i)} />
                <span className="marca" style={{ background: corDaOperadora(nome) }} />
                <span className="nome">{nome}</span>
                <span className="numero">{formatarInteiro(porOperadora[i])}</span>
              </label>
            </li>
          ))}
        </ul>
        <p className="ajuda">Nenhuma marcada mostra todas. Os números seguem os filtros de local e tecnologia.</p>
      </fieldset>

      <fieldset>
        <legend>Tecnologia</legend>
        <div className="grupo">
          {GERACOES.map((g) => (
            <button key={g.nome} type="button" aria-pressed={(filtros.geracoes & g.bit) !== 0}
              onClick={() => aoMudar({ geracoes: filtros.geracoes ^ g.bit })}>
              {g.nome}
            </button>
          ))}
        </div>
        <div className="grupo">
          {MODOS.map((m) => (
            <button key={m.valor} type="button" aria-pressed={filtros.modo === m.valor}
              onClick={() => aoMudar({ modo: m.valor })}>
              {m.nome}
            </button>
          ))}
        </div>
        <p className="ajuda">{descreverTecnologia(filtros.geracoes, filtros.modo)}</p>
      </fieldset>

      <fieldset>
        <legend>Local</legend>
        <label className="campo">Região
          <select value={filtros.regiao} onChange={(e) => aoMudar({ regiao: e.target.value, uf: "", municipio: "" })}>
            <option value="">Todas</option>
            {regioes.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="campo">Estado
          <select value={filtros.uf} onChange={(e) => aoMudar({ uf: e.target.value, municipio: "" })}>
            <option value="">Todos</option>
            {ufs.map((u) => <option key={u}>{u}</option>)}
          </select>
        </label>
        <label className="campo">Município
          <input type="search" list="lista-municipios" value={busca} placeholder="Digite o nome"
            onChange={(e) => {
              setBusca(e.target.value);
              const m = opcoes.find((x) => rotulo(x) === e.target.value);
              if (m) aoMudar({ municipio: m.codigo });
              else if (!e.target.value) aoMudar({ municipio: "" });
            }} />
          <datalist id="lista-municipios">
            {opcoes.map((m) => <option key={m.codigo} value={rotulo(m)} />)}
          </datalist>
        </label>
      </fieldset>

      <fieldset>
        <legend>Maiores municípios (população)</legend>
        <div className="grupo">
          {TOPS.map((n) => (
            <button key={n} type="button" aria-pressed={!outroTop && filtros.topN === n}
              onClick={() => { setPersonalizado(false); aoMudar({ topN: n }); }}>
              {n === 0 ? "Todos" : `Top ${n}`}
            </button>
          ))}
          <button type="button" aria-pressed={outroTop} onClick={() => setPersonalizado(true)}>Outro</button>
        </div>
        {outroTop && (
          <label className="campo">Quantidade de municípios
            <input type="number" min={1} max={5571} value={filtros.topN || ""}
              onChange={(e) => aoMudar({ topN: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
          </label>
        )}
        <label className="campo">Ranking
          <select value={filtros.topEscopo}
            onChange={(e) => aoMudar({ topEscopo: e.target.value as Filtros["topEscopo"] })}>
            <option value="brasil">Nacional</option>
            <option value="uf">Dentro de cada estado</option>
          </select>
        </label>
      </fieldset>

      <button type="button" className="limpar" onClick={() => { setPersonalizado(false); aoMudar(FILTROS_INICIAIS); }}>
        Limpar filtros
      </button>
    </aside>
  );
}
