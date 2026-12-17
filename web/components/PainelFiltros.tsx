"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { rotuloDoMunicipio as rotulo } from "../lib/busca.ts";
import {
  FILTROS_INICIAIS,
  GERACOES,
  descreverTecnologia,
  type Filtros,
  type ModoTecnologia,
  type Municipio,
} from "../lib/filtro.ts";
import { corDaOperadora, formatarInteiro } from "../lib/visual.ts";
import Icone from "./Icone.tsx";
import { useFolha } from "./useFolha.tsx";
import { useTema } from "./Tema.tsx";

interface Props {
  operadoras: string[];
  municipios: Municipio[];
  porOperadora: number[];
  filtros: Filtros;
  aoMudar: (mudancas: Partial<Filtros>) => void;
  aoRecolher: () => void;
  rodape: ReactNode; // datas das fontes
  total: number; // ERBs no recorte, mostrado no botao do celular
  saindo: boolean; // animando o fechamento
  ativos: number; // grupos de filtro em uso
}

const MODOS: { valor: ModoTecnologia; nome: string }[] = [
  { valor: "contem", nome: "Contém" },
  { valor: "somente", nome: "Somente" },
  { valor: "sem", nome: "Sem" },
];
const TOPS = [0, 50, 100, 500];

/** Bloco que abre e fecha; o resumo mostra o que esta em uso mesmo fechado. */
function Bloco({ titulo, resumo, children }: { titulo: string; resumo: string; children: ReactNode }) {
  return (
    <details className="bloco" open>
      <summary><span>{titulo}</span><small>{resumo}</small></summary>
      <fieldset>
        <legend className="so-leitor">{titulo}</legend>
        {children}
      </fieldset>
    </details>
  );
}

export default function PainelFiltros({
  operadoras, municipios, porOperadora, filtros, aoMudar, aoRecolher, rodape, total, saindo, ativos,
}: Props) {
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

  const { paleta } = useTema();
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

  const folha = useFolha(aoRecolher);
  const marcadas = filtros.operadoras.length;
  const tecnologias = GERACOES.filter((g) => filtros.geracoes & g.bit).map((g) => g.nome);
  const modo = MODOS.find((m) => m.valor === filtros.modo)!.nome;
  const municipio = municipios.find((m) => m.codigo === filtros.municipio);
  const local = municipio ? rotulo(municipio) : filtros.uf || filtros.regiao || "Brasil";
  const limpar = () => {
    setPersonalizado(false);
    aoMudar(FILTROS_INICIAIS);
  };

  return (
    <aside className={`filtros ${folha.classe}${saindo ? " saindo" : ""}`} id="filtros" aria-label="Filtros">
      {folha.alca}
      <header className="filtros-topo">
        <p className="titulo">ERBs de telefonia móvel no Brasil</p>
        <button type="button" onClick={aoRecolher} aria-label="Fechar os filtros" title="Fechar os filtros">
          <Icone nome="recolher" />
        </button>
        <div className="situacao">
          <span>{ativos === 0 ? "Nenhum filtro em uso" : `${ativos} filtro${ativos > 1 ? "s" : ""} em uso`}</span>
          <button type="button" className="limpar" onClick={limpar} disabled={ativos === 0}>Limpar filtros</button>
        </div>
      </header>
      <Bloco titulo="Operadora" resumo={marcadas ? `${marcadas} marcada${marcadas > 1 ? "s" : ""}` : "Todas"}>
        <ul className="operadoras">
          {operadoras.map((nome, i) => (
            <li key={nome}>
              <label>
                <input type="checkbox" checked={filtros.operadoras.includes(i)} onChange={() => alternarOperadora(i)} />
                <span className="marca" style={{ background: corDaOperadora(nome, paleta) }} />
                <span className="nome">{nome}</span>
                <span className="numero">{formatarInteiro(porOperadora[i])}</span>
              </label>
            </li>
          ))}
        </ul>
        <p className="ajuda">Nenhuma marcada mostra todas. Os números seguem os filtros de local e tecnologia.</p>
      </Bloco>

      <Bloco titulo="Tecnologia" resumo={tecnologias.length ? `${modo} ${tecnologias.join(", ")}` : "Todas"}>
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
      </Bloco>

      <Bloco titulo="Local" resumo={local}>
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
      </Bloco>

      <Bloco titulo="Maiores municípios" resumo={filtros.topN ? `Top ${filtros.topN}` : "Todos"}>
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
      </Bloco>

      <Bloco titulo="Compartilhamento" resumo={filtros.ranSharing ? "Só RAN sharing" : "Todas"}>
        <label className="opcao">
          <input type="checkbox" checked={filtros.ranSharing}
            onChange={(e) => aoMudar({ ranSharing: e.target.checked })} />
          <span>Só ERBs com indício de RAN sharing</span>
        </label>
        <p className="ajuda">
          Vale para ERBs marcadas como “Ran Sharing” no tipo de infraestrutura ou licenciadas em conjunto
          com outra operadora de celular, segundo o Mosaico da Anatel. Nem todo acordo aparece nesses
          campos, então o filtro mostra um mínimo, não todo o compartilhamento.
        </p>
      </Bloco>

      <p className="ajuda rodape">{rodape}</p>
      <div className="rodape-da-folha">
        <button type="button" onClick={limpar} disabled={ativos === 0}>Limpar filtros</button>
        <button type="button" className="ver-sites" onClick={aoRecolher}>
          Ver {formatarInteiro(total)} ERBs
        </button>
      </div>
    </aside>
  );
}
