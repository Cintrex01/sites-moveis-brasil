"use client";

import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { analisarLacunas, comparar, type ConsultaCobertura, type TipoLacuna } from "../lib/analise.ts";
import {
  SINAIS, colunasDe, fracaoAgregada, fracaoDoMunicipio, type Medida, type Sinal,
} from "../lib/cobertura.ts";
import { sitesDoLocal } from "../lib/busca.ts";
import { raioProporcional } from "../lib/geo.ts";
import { carregarDados, carregarEstacoes, type Dados } from "../lib/dados.ts";
import { ABAS, deQuery, paraQuery, type Aba, type EscolhaNivel } from "../lib/endereco.ts";
import { baixar, csvDasLacunas, csvDoComparativo, csvDosSites } from "../lib/exportacao.ts";
import {
  FILTROS_INICIAIS,
  agregar,
  atendeGeografia,
  classeDe,
  limitesDeClasse,
  rotulosDasClasses,
  valorDaMetrica,
  type Contagem,
  type Filtros,
  type Metrica,
  type MetricaDeSites,
} from "../lib/filtro.ts";
import {
  COR_OUTRAS, COR_SEM_SITE, corDaOperadora, coresDasClasses, formatarInteiro, formatarPercentual,
} from "../lib/visual.ts";
import BuscaEstacao from "./BuscaEstacao.tsx";
import DetalheSites from "./DetalheSites.tsx";
import type { Coloracao, Nivel, Simbolos } from "./Mapa.tsx";
import MapasPorOperadora from "./MapasPorOperadora.tsx";
import PainelFiltros from "./PainelFiltros.tsx";
import VistaComparativo from "./VistaComparativo.tsx";
import VistaLacunas from "./VistaLacunas.tsx";
import VistaSobre from "./VistaSobre.tsx";

// o MapLibre depende do navegador
const Mapa = dynamic(() => import("./Mapa.tsx"), { ssr: false });

const METRICAS: Record<Metrica, string> = {
  sites: "Quantidade de sites",
  habitantes: "Habitantes por site",
  participacao: "% dos sites no filtro de tecnologia",
  cobertura: "Cobertura: % dos moradores",
  coberturaArea: "Cobertura: % da área",
};
// classes fixas, para as cores significarem o mesmo em qualquer filtro
const LIMITES_COBERTURA = [0.2, 0.5, 0.8, 0.95, 1];
// circulos proporcionais: raio maximo por nivel e cor quando nao ha uma unica operadora
const RAIO_MAXIMO = { uf: 34, municipio: 22 };
const COR_SIMBOLO = "#3d4a5c";
const COR_AREA_NEUTRA = "#f4f3ee";
const medidaDa = (m: Metrica): Medida | null =>
  m === "cobertura" ? "pessoas" : m === "coberturaArea" ? "area" : null;
const NIVEIS: { valor: EscolhaNivel; nome: string }[] = [
  { valor: "auto", nome: "Automático" },
  { valor: "uf", nome: "Estados" },
  { valor: "municipio", nome: "Municípios" },
  { valor: "pontos", nome: "Sites" },
  { valor: "operadoras", nome: "Por operadora" },
];

function nivelAutomatico(zoom: number, f: Filtros): Nivel {
  if (f.municipio || zoom >= 8.5) return "pontos";
  if (f.uf || zoom >= 5.5) return "municipio";
  return "uf";
}

const formatar = (v: number, metrica: Metrica) =>
  metrica === "participacao" || medidaDa(metrica) ? formatarPercentual(v) : formatarInteiro(v);

export default function Painel() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    carregarDados().then(setDados).catch((e: Error) => setErro(e.message));
  }, []);

  if (erro) {
    return (
      <p className="carregando" role="alert">
        Não foi possível carregar os dados ({erro}). Rode <code>python pipeline/export_web.py</code> e recarregue.
      </p>
    );
  }
  if (!dados) return <p className="carregando">Carregando dados…</p>;
  return <Conteudo dados={dados} />;
}

function Conteudo({ dados }: { dados: Dados }) {
  // este componente so e montado no navegador, entao a URL ja pode ser lida
  const [inicial] = useState(() => deQuery(window.location.search, dados.meta.operadoras, dados.municipios));
  const [filtros, setFiltros] = useState<Filtros>(inicial.filtros);
  const [metrica, setMetrica] = useState<Metrica>(inicial.metrica);
  const [escolhaNivel, setEscolhaNivel] = useState<EscolhaNivel>(inicial.nivel);
  const [aba, setAba] = useState<Aba>(inicial.aba);
  const [lacuna, setLacuna] = useState<TipoLacuna>(inicial.lacuna);
  const [sinal, setSinal] = useState<Sinal>(inicial.sinal);
  const [zoom, setZoom] = useState(3.5);
  const [selecao, setSelecao] = useState<number[]>([]);
  // ultima estacao encontrada pela busca
  const [foco, setFoco] = useState<{ site: number; estacao: string } | null>(null);
  const centroRef = useRef<HTMLElement>(null);

  const adiados = useDeferredValue(filtros);
  const resultado = useMemo(
    () => agregar(dados.sites, dados.municipios, dados.meta.operadoras.length, adiados),
    [dados, adiados],
  );
  const porOperadora = escolhaNivel === "operadoras";
  const nivel: Nivel = escolhaNivel === "auto" || escolhaNivel === "operadoras"
    ? nivelAutomatico(zoom, adiados) : escolhaNivel;

  const indiceUf = useMemo(
    () => new Map(dados.municipios.map((m) => [m.codigo.slice(0, 2), m.uf])),
    [dados],
  );
  const porCodigo = useMemo(() => new Map(dados.municipios.map((m) => [m.codigo, m])), [dados]);

  // contagem de cada area do nivel atual, indexada pelo codigo da malha
  const areas = useMemo(() => {
    const mapa = new Map<string, Contagem>();
    if (nivel === "municipio") return resultado.porMunicipio;
    for (const [codigo, uf] of indiceUf) {
      const contagem = resultado.porUf.get(uf);
      if (contagem) mapa.set(codigo, contagem);
    }
    return mapa;
  }, [nivel, resultado, indiceUf]);

  const nomesMarcados = useMemo(
    () => adiados.operadoras.map((i) => dados.meta.operadoras[i]), [dados, adiados]);
  const municipiosNoLocal = useMemo(
    () => dados.municipios.flatMap((m, i) => (atendeGeografia(m, adiados) ? [i] : [])),
    [dados, adiados]);
  const medida = medidaDa(metrica);

  // valor que colore cada area; null = sem site (ou sem dado de cobertura)
  const valores = useMemo(() => {
    if (!medida) {
      const metricaDeSites = metrica as MetricaDeSites;
      return new Map([...areas].map(([c, a]) => [c, valorDaMetrica(a, metricaDeSites)]));
    }
    // o codigo da UF sao os dois primeiros digitos do codigo do municipio
    const grupos = new Map<string, number[]>();
    for (const i of municipiosNoLocal) {
      const codigo = dados.municipios[i].codigo;
      const chave = nivel === "municipio" ? codigo : codigo.slice(0, 2);
      const grupo = grupos.get(chave);
      if (grupo) grupo.push(i);
      else grupos.set(chave, [i]);
    }
    const colunas = colunasDe(dados.cobertura, nomesMarcados);
    return new Map([...areas.keys()].map((c) =>
      [c, fracaoAgregada(dados.cobertura, sinal, medida, colunas, grupos.get(c) ?? [])]));
  }, [areas, metrica, medida, sinal, nivel, dados, municipiosNoLocal, nomesMarcados]);

  const { coloracao, limites } = useMemo(() => {
    // quantidade vira circulo; a area so distingue com e sem site
    if (metrica === "sites") {
      const coloracao: Coloracao = {
        cores: [COR_AREA_NEUTRA],
        classes: new Map([...valores].map(([c, v]) => [c, v === null ? -1 : 0])),
      };
      return { coloracao, limites: [] as number[] };
    }
    const limites = medida ? LIMITES_COBERTURA
      : limitesDeClasse([...valores.values()].filter((v): v is number => v !== null));
    const coloracao: Coloracao = {
      cores: coresDasClasses(limites.length),
      classes: new Map([...valores].map(([c, v]) => [c, v === null ? -1 : classeDe(v, limites)])),
    };
    return { coloracao, limites };
  }, [valores, medida, metrica]);

  const maiorValor = useMemo(
    () => (metrica === "sites" ? Math.max(0, ...[...valores.values()].map((v) => v ?? 0)) : 0),
    [valores, metrica]);
  const simbolos = useMemo<Simbolos | null>(() => {
    if (metrica !== "sites" || nivel === "pontos") return null;
    return {
      cor: nomesMarcados.length === 1 ? corDaOperadora(nomesMarcados[0]) : COR_SIMBOLO,
      raios: new Map([...valores].map(([c, v]) =>
        [c, raioProporcional(v ?? 0, maiorValor, RAIO_MAXIMO[nivel])])),
    };
  }, [metrica, nivel, valores, maiorValor, nomesMarcados]);
  // tres referencias de tamanho para a legenda dos circulos
  const referencias = [...new Set([1, 4, 16].map((d) => Math.ceil(maiorValor / d)))].filter((v) => v > 0);

  const nomeDaArea = useCallback((codigo: string) => {
    if (nivel === "uf") return indiceUf.get(codigo) ?? codigo;
    const m = porCodigo.get(codigo);
    return m ? `${m.nome} (${m.uf})` : codigo;
  }, [nivel, indiceUf, porCodigo]);

  const descreverArea = useCallback((codigo: string): [string, string] | null => {
    const area = areas.get(codigo);
    if (!area) return null;
    const valor = valores.get(codigo) ?? null;
    const unidades: Record<Metrica, string> = {
      sites: "sites",
      habitantes: "habitantes por site",
      participacao: "dos sites",
      cobertura: `dos moradores com sinal (${SINAIS[sinal]})`,
      coberturaArea: `da área com sinal (${SINAIS[sinal]})`,
    };
    const texto = valor === null ? (medida ? "Sem dado de cobertura" : "Nenhum site no recorte")
      : `${formatar(valor, metrica)} ${unidades[metrica]}`;
    // na metrica de quantidade o numero de sites ja e o valor em destaque
    const repetido = metrica === "sites" && valor !== null;
    const titulo = repetido ? nomeDaArea(codigo)
      : `${nomeDaArea(codigo)} · ${formatarInteiro(area.recorte)} sites`;
    return [titulo, texto];
  }, [areas, valores, metrica, medida, sinal, nomeDaArea]);

  const mudar = useCallback((mudancas: Partial<Filtros>) => {
    setFiltros((f) => ({ ...f, ...mudancas }));
    setSelecao([]);
  }, []);

  const escolherArea = useCallback((codigo: string) => {
    if (nivel === "uf") mudar({ uf: indiceUf.get(codigo) ?? "", municipio: "" });
    else mudar({ municipio: codigo });
    setEscolhaNivel("auto");
  }, [nivel, indiceUf, mudar]);

  const buscarEstacao = useCallback(async (estacao: string) => {
    const site = (await carregarEstacoes()).get(estacao);
    if (site === undefined) return false;
    // os filtros sao limpos para o site nao ficar escondido
    setFiltros({ ...FILTROS_INICIAIS, municipio: dados.municipios[dados.sites.mun[site]].codigo });
    setEscolhaNivel("auto");
    setAba("mapa");
    setSelecao(sitesDoLocal(dados.sites, site));
    setFoco({ site, estacao });
    // no celular a busca fica abaixo do mapa
    centroRef.current?.scrollIntoView({ block: "start" });
    return true;
  }, [dados]);

  // na cobertura interessam as piores areas; nas demais metricas, as maiores
  const destaques = useMemo(() => [...areas]
    .map(([codigo, a]) => ({ codigo, valor: valores.get(codigo) ?? null, sites: a.recorte }))
    .filter((x): x is { codigo: string; valor: number; sites: number } => x.valor !== null)
    .sort((a, b) => (medida ? a.valor - b.valor : b.valor - a.valor) || b.sites - a.sites)
    .slice(0, 10), [areas, valores, medida]);

  // a URL acompanha a tela, para o link poder ser copiado a qualquer momento
  useEffect(() => {
    const query = paraQuery(
      { filtros, aba, metrica, nivel: escolhaNivel, lacuna, sinal }, dados.meta.operadoras);
    window.history.replaceState(null, "", query ? `?${query}` : window.location.pathname);
  }, [filtros, aba, metrica, escolhaNivel, lacuna, sinal, dados]);

  const comparativo = useMemo(
    () => aba === "comparativo"
      ? comparar(dados.sites, dados.municipios, dados.meta.operadoras.length, adiados) : null,
    [aba, dados, adiados],
  );
  const lacunas = useMemo(() => {
    if (aba !== "lacunas") return null;
    const colunas = colunasDe(dados.cobertura, nomesMarcados);
    const consultar: ConsultaCobertura = (tecnologia, i) => {
      const fracao = fracaoDoMunicipio(dados.cobertura, tecnologia, "pessoas", colunas, i);
      const moradores = dados.cobertura.moradores[i];
      return fracao === null || moradores === null ? null : { fracao, moradores };
    };
    return analisarLacunas(dados.sites, dados.municipios, adiados, lacuna, consultar);
  }, [aba, dados, adiados, lacuna, nomesMarcados]);

  const [aviso, setAviso] = useState("");
  const [exportando, setExportando] = useState(false);
  useEffect(() => {
    if (!aviso) return;
    const espera = setTimeout(() => setAviso(""), 5000);
    return () => clearTimeout(espera);
  }, [aviso]);

  const copiarLink = () => {
    navigator.clipboard.writeText(window.location.href)
      .then(() => setAviso("Link copiado."))
      .catch(() => setAviso("Não foi possível copiar. Copie o endereço da barra do navegador."));
  };

  const exportar = async () => {
    setExportando(true);
    try {
      if (comparativo) baixar("comparativo-operadoras.csv", csvDoComparativo(dados, comparativo, municipiosNoLocal));
      else if (lacunas) baixar(`lacunas-${lacuna}.csv`, csvDasLacunas(dados, lacunas, lacuna));
      else baixar("sites.csv", await csvDosSites(dados, resultado.indices));
    } catch (e) {
      setAviso(`Não foi possível exportar: ${(e as Error).message}`);
    } finally {
      setExportando(false);
    }
  };

  const abrirNoMapa = useCallback((codigo: string) => {
    mudar({ municipio: codigo });
    setEscolhaNivel("auto");
    setAba("mapa");
  }, [mudar]);

  const sobre = aba === "sobre";
  // ao voltar de "Sobre os dados", reabre a visao em que a pessoa estava
  const visaoDoPainel = useRef<Aba>("mapa");
  if (!sobre) visaoDoPainel.current = aba;
  const abrirAba = (a: Aba) => {
    setAba(a);
    setSelecao([]);
  };

  const quantidade = comparativo ? comparativo.operadoras.length
    : lacunas ? lacunas.linhas.length : resultado.total;
  const unidade = comparativo ? "operadoras" : lacunas ? "municípios" : "sites";

  const atualizacao = dados.meta.atualizacaoAnatel
    ? new Date(dados.meta.atualizacaoAnatel).toLocaleDateString("pt-BR") : "não informada";

  return (
    <div className={sobre ? "app em-sobre" : "app"}>
      <header className="topo">
        <h1>Sites de telefonia móvel no Brasil</h1>
        <nav className="abas" aria-label="Seção">
          <button type="button" aria-current={sobre ? undefined : "page"}
            onClick={() => abrirAba(visaoDoPainel.current)}>Painel</button>
          <button type="button" aria-current={sobre ? "page" : undefined}
            onClick={() => abrirAba("sobre")}>{ABAS.sobre}</button>
        </nav>
        <p>
          Anatel: sites de {atualizacao}, cobertura de {dados.cobertura.periodo.replace("-", "/")} ·
          População IBGE {dados.meta.anoPopulacao}
        </p>
        <div className="acoes">
          <span role="status">{aviso}</span>
          <button type="button" onClick={copiarLink}>Copiar link</button>
          {!sobre && (
            <button type="button" onClick={exportar}
              disabled={exportando || quantidade === 0 || filtros !== adiados}>
              {exportando ? "Gerando…" : `Exportar CSV (${formatarInteiro(quantidade)} ${unidade})`}
            </button>
          )}
        </div>
      </header>

      <PainelFiltros operadoras={dados.meta.operadoras} municipios={dados.municipios}
        porOperadora={resultado.porOperadora} filtros={filtros} aoMudar={mudar}>
        <BuscaEstacao aoBuscar={buscarEstacao} />
      </PainelFiltros>

      <main className="centro" ref={centroRef}>
        <dl className="indicadores">
          <div><dt>Sites (operadora + local)</dt><dd>{formatarInteiro(resultado.total)}</dd></div>
          <div><dt>Locais físicos</dt><dd>{formatarInteiro(resultado.locais)}</dd></div>
          <div>
            <dt>Municípios com site</dt>
            <dd>{formatarInteiro(resultado.municipiosComSite)}
              <small> de {formatarInteiro(resultado.municipiosNoFiltro)}</small></dd>
          </div>
          <div>
            <dt>Com 5G</dt>
            <dd>{resultado.total ? formatarPercentual(resultado.com5g / resultado.total) : "–"}</dd>
          </div>
        </dl>

        <nav className="abas" aria-label="Visão">
          {(Object.keys(ABAS) as Aba[]).filter((a) => a !== "sobre").map((a) => (
            <button key={a} type="button" aria-current={aba === a ? "page" : undefined}
              onClick={() => abrirAba(a)}>{ABAS[a]}</button>
          ))}
        </nav>

        <div className="vistas">
        {/* o mapa fica montado (so invisivel) para manter a posicao ao trocar de aba */}
        <div className={aba === "mapa" ? "vista-mapa" : "vista-mapa oculta"}>
        <div className="barra">
          <div className="grupo" role="group" aria-label="Nível do mapa">
            {NIVEIS.map((n) => (
              <button key={n.valor} type="button" aria-pressed={escolhaNivel === n.valor}
                onClick={() => setEscolhaNivel(n.valor)}>{n.nome}</button>
            ))}
          </div>
          {!porOperadora && nivel !== "pontos" && (
            <div className="seletores">
              <label>Indicador{" "}
                <select value={metrica} onChange={(e) => setMetrica(e.target.value as Metrica)}>
                  {Object.entries(METRICAS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                </select>
              </label>
              {medida && (
                <label>Sinal{" "}
                  <select value={sinal} onChange={(e) => setSinal(e.target.value as Sinal)}>
                    {Object.entries(SINAIS).map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}
        </div>

        <div className="area-mapa">
          <Mapa dados={dados} filtros={adiados} resultado={resultado} nivel={nivel} coloracao={coloracao}
            descreverArea={descreverArea} aoMudarZoom={setZoom} aoEscolherArea={escolherArea}
            aoEscolherSites={setSelecao} simbolos={simbolos} selecao={selecao}
            foco={foco} />

          {porOperadora && (
            <MapasPorOperadora dados={dados} filtros={adiados}
              aoEscolherUf={(uf) => mudar({ uf, municipio: "" })} />
          )}

          {!porOperadora && <div className="legenda">
            {nivel === "pontos" ? (
              <>
                <strong>Operadora</strong>
                {["VIVO", "TIM", "CLARO"].map((o) => (
                  <span key={o}><i style={{ background: corDaOperadora(o) }} />{o}</span>
                ))}
                <span><i style={{ background: COR_OUTRAS }} />Demais</span>
              </>
            ) : simbolos ? (
              <>
                <strong>{METRICAS.sites}</strong>
                {referencias.map((v) => {
                  const lado = 2 * raioProporcional(v, maiorValor, RAIO_MAXIMO[nivel]);
                  return (
                    <span key={v}>
                      <b style={{ width: 2 * RAIO_MAXIMO[nivel] }}>
                        <i className="circulo" style={{ width: lado, height: lado, background: simbolos.cor }} />
                      </b>
                      {formatarInteiro(v)}
                    </span>
                  );
                })}
                <span><i style={{ background: COR_SEM_SITE }} />Sem site no recorte</span>
              </>
            ) : (
              <>
                <strong>{METRICAS[metrica]}{medida && ` (${SINAIS[sinal]})`}</strong>
                {rotulosDasClasses(limites, (v) => formatar(v, metrica), metrica === "sites").map((rotulo, i) => (
                  <span key={limites[i]}><i style={{ background: coloracao.cores[i] }} />{rotulo}</span>
                ))}
                <span><i style={{ background: COR_SEM_SITE }} />{medida ? "Sem dado" : "Sem site no recorte"}</span>
                {medida && (
                  <small>
                    {nomesMarcados.length > 1 ? "Maior valor entre as marcadas. " : ""}
                    Não usa o filtro de tecnologia.
                  </small>
                )}
              </>
            )}
          </div>}

          {resultado.total === 0 && <p className="aviso">Nenhum site atende a esta combinação de filtros.</p>}
          {selecao.length > 0 && <DetalheSites dados={dados} indices={selecao}
            destaque={foco?.estacao} aoFechar={() => setSelecao([])} />}
        </div>

        {!porOperadora && nivel !== "pontos" && destaques.length > 0 && (
          <details className="tabela">
            <summary>
              Tabela: 10 {nivel === "uf" ? "estados" : "municípios"} com {medida ? "menor cobertura" : "maior valor"}
            </summary>
            <table>
              <thead><tr><th>Local</th><th>{METRICAS[metrica]}</th><th>Sites</th></tr></thead>
              <tbody>
                {destaques.map((d) => (
                  <tr key={d.codigo}>
                    <td><button type="button" onClick={() => escolherArea(d.codigo)}>{nomeDaArea(d.codigo)}</button></td>
                    <td>{formatar(d.valor, metrica)}</td>
                    <td>{formatarInteiro(d.sites)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
        </div>

        {comparativo && (
          <div className="relatorio">
            <VistaComparativo operadoras={dados.meta.operadoras} comparativo={comparativo}
              marcadas={adiados.operadoras} cobertura={dados.cobertura}
              municipiosNoLocal={municipiosNoLocal} />
          </div>
        )}
        {lacunas && (
          <div className="relatorio">
            <VistaLacunas operadoras={dados.meta.operadoras} municipios={dados.municipios}
              lacunas={lacunas} tipo={lacuna} aoMudarTipo={setLacuna} aoAbrir={abrirNoMapa}
              periodo={dados.cobertura.periodo} marcadas={nomesMarcados} />
          </div>
        )}
        </div>
      </main>

      {sobre && <VistaSobre dados={dados} />}
    </div>
  );
}
