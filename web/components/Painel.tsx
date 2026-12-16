"use client";

import dynamic from "next/dynamic";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { analisarLacunas, comparar, type ConsultaCobertura, type TipoLacuna } from "../lib/analise.ts";
import {
  SINAIS, colunasDe, fracaoAgregada, fracaoDoMunicipio, type Medida, type Sinal,
} from "../lib/cobertura.ts";
import { sitesDoLocal } from "../lib/busca.ts";
import { raioProporcional } from "../lib/geo.ts";
import { carregarDados, carregarEstacoes, type Dados } from "../lib/dados.ts";
import type { Andamento } from "../lib/download.ts";
import { ABAS, deQuery, estacaoDoEndereco, paraQuery, type Aba, type EscolhaNivel } from "../lib/endereco.ts";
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
import { corDaOperadora, coresDasClasses, formatarInteiro, formatarPercentual } from "../lib/visual.ts";
import AvisoDeDownload from "./AvisoDeDownload.tsx";
import Busca from "./Busca.tsx";
import Carregamento from "./Carregamento.tsx";
import DetalheSites from "./DetalheSites.tsx";
import Icone from "./Icone.tsx";
import type { Coloracao, Nivel, Simbolos } from "./Mapa.tsx";
import MapasPorOperadora from "./MapasPorOperadora.tsx";
import Menu, { BotaoDoMenu } from "./Menu.tsx";
import Numero from "./Numero.tsx";
import PainelFiltros from "./PainelFiltros.tsx";
import { ProvedorDoTema, useTema } from "./Tema.tsx";
import VistaComparativo from "./VistaComparativo.tsx";
import VistaLacunas from "./VistaLacunas.tsx";
import { usePresenca } from "./usePresenca.ts";
import { TELA_ESTREITA, useTelaEstreita } from "./useTelaEstreita.ts";
import VistaSobre from "./VistaSobre.tsx";

// o MapLibre depende do navegador
const importarMapa = () => import("./Mapa.tsx");
const Mapa = dynamic(importarMapa, { ssr: false });
// o codigo do mapa e baixado junto com os dados, e nao depois deles
if (typeof window !== "undefined") void importarMapa().catch(() => {});

const METRICAS: Record<Metrica, string> = {
  sites: "Quantidade de ERBs",
  habitantes: "Habitantes por ERB",
  participacao: "% das ERBs no filtro de tecnologia",
  cobertura: "Cobertura: % dos moradores",
  coberturaArea: "Cobertura: % da área",
};
// classes fixas, para as cores significarem o mesmo em qualquer filtro
const LIMITES_COBERTURA = [0.2, 0.5, 0.8, 0.95, 1];
// circulos proporcionais: raio maximo por nivel
const RAIO_MAXIMO = { uf: 34, municipio: 22 };
const medidaDa = (m: Metrica): Medida | null =>
  m === "cobertura" ? "pessoas" : m === "coberturaArea" ? "area" : null;
const NIVEIS: { valor: EscolhaNivel; nome: string }[] = [
  { valor: "pontos", nome: "ERBs" },
  { valor: "uf", nome: "Estados" },
  { valor: "municipio", nome: "Municípios" },
  { valor: "operadoras", nome: "Por operadora" },
];

// no computador os filtros comecam abertos; em telas estreitas eles cobririam o mapa
const CHAVE_DOS_FILTROS = "filtros-abertos";

function filtrosComecamAbertos(): boolean {
  if (window.matchMedia(TELA_ESTREITA).matches) return false;
  try {
    return window.localStorage.getItem(CHAVE_DOS_FILTROS) !== "nao";
  } catch {
    return true;
  }
}

const formatar = (v: number, metrica: Metrica) =>
  metrica === "participacao" || medidaDa(metrica) ? formatarPercentual(v) : formatarInteiro(v);

// se o mapa base nao responder, a tela de abertura sai assim mesmo
const ESPERA_MAXIMA_DO_MAPA_MS = 8000;

export default function Painel() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [progresso, setProgresso] = useState(0);
  const [desenhado, setDesenhado] = useState(false);
  const aoDesenhar = useCallback(() => setDesenhado(true), []);

  useEffect(() => {
    // os arquivos valem 80% da barra; o primeiro desenho do mapa completa
    carregarDados((fracao) => setProgresso(fracao * 0.8)).then(setDados).catch((e: Error) => setErro(e.message));
  }, []);
  useEffect(() => {
    if (!dados || desenhado) return;
    const espera = setTimeout(aoDesenhar, ESPERA_MAXIMA_DO_MAPA_MS);
    return () => clearTimeout(espera);
  }, [dados, desenhado, aoDesenhar]);

  const abertura = usePresenca(desenhado ? null : true, 500);

  return (
    <>
      {dados && (
        <div className="raiz" inert={!desenhado}>
          <ProvedorDoTema>
            <Conteudo dados={dados} aoDesenhar={aoDesenhar} />
          </ProvedorDoTema>
        </div>
      )}
      {abertura.valor && (
        <Carregamento erro={erro} saindo={abertura.saindo}
          progresso={abertura.saindo ? 1 : progresso} />
      )}
    </>
  );
}

function Conteudo({ dados, aoDesenhar }: { dados: Dados; aoDesenhar: () => void }) {
  const { paleta } = useTema();
  // este componente so e montado no navegador, entao a URL ja pode ser lida
  const [inicial] = useState(() => deQuery(window.location.search, dados.meta.operadoras, dados.municipios));
  const [filtros, setFiltros] = useState<Filtros>(inicial.filtros);
  const [metrica, setMetrica] = useState<Metrica>(inicial.metrica);
  const [escolhaNivel, setEscolhaNivel] = useState<EscolhaNivel>(inicial.nivel);
  const [aba, setAba] = useState<Aba>(inicial.aba);
  const [lacuna, setLacuna] = useState<TipoLacuna>(inicial.lacuna);
  const [sinal, setSinal] = useState<Sinal>(inicial.sinal);
  const [selecao, setSelecao] = useState<number[]>([]);
  // ultima estacao encontrada pela busca
  const [foco, setFoco] = useState<{ site: number; estacao: string } | null>(null);
  const [filtrosAbertos, setFiltrosAbertos] = useState(filtrosComecamAbertos);
  const estreita = useTelaEstreita();
  const [menuAberto, setMenuAberto] = useState(false);
  const abrirFiltros = (abertos: boolean) => {
    setFiltrosAbertos(abertos);
    setMenuAberto(false);
    if (window.matchMedia(TELA_ESTREITA).matches) {
      // no celular so um painel de cada vez
      if (abertos) setSelecao([]);
      return;
    }
    try {
      window.localStorage.setItem(CHAVE_DOS_FILTROS, abertos ? "sim" : "nao");
    } catch {
      // sem armazenamento, a escolha vale so nesta visita
    }
  };

  const adiados = useDeferredValue(filtros);
  const resultado = useMemo(
    () => agregar(dados.sites, dados.municipios, dados.meta.operadoras.length, adiados),
    [dados, adiados],
  );
  const porOperadora = escolhaNivel === "operadoras";
  // os mapas por operadora cobrem o mapa interativo, que fica no nivel mais leve
  const nivel: Nivel = escolhaNivel === "operadoras" ? "uf" : escolhaNivel;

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
        cores: [paleta.areaNeutra],
        classes: new Map([...valores].map(([c, v]) => [c, v === null ? -1 : 0])),
      };
      return { coloracao, limites: [] as number[] };
    }
    const limites = medida ? LIMITES_COBERTURA
      : limitesDeClasse([...valores.values()].filter((v): v is number => v !== null));
    const coloracao: Coloracao = {
      cores: coresDasClasses(limites.length, paleta),
      classes: new Map([...valores].map(([c, v]) => [c, v === null ? -1 : classeDe(v, limites)])),
    };
    return { coloracao, limites };
  }, [valores, medida, metrica, paleta]);

  const maiorValor = useMemo(
    () => (metrica === "sites" ? Math.max(0, ...[...valores.values()].map((v) => v ?? 0)) : 0),
    [valores, metrica]);
  const simbolos = useMemo<Simbolos | null>(() => {
    if (metrica !== "sites" || nivel === "pontos") return null;
    return {
      cor: nomesMarcados.length === 1 ? corDaOperadora(nomesMarcados[0], paleta) : paleta.simbolo,
      raios: new Map([...valores].map(([c, v]) =>
        [c, raioProporcional(v ?? 0, maiorValor, RAIO_MAXIMO[nivel])])),
    };
  }, [metrica, nivel, valores, maiorValor, nomesMarcados, paleta]);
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
      sites: "ERBs",
      habitantes: "habitantes por ERB",
      participacao: "das ERBs",
      cobertura: `dos moradores com sinal (${SINAIS[sinal]})`,
      coberturaArea: `da área com sinal (${SINAIS[sinal]})`,
    };
    const texto = valor === null ? (medida ? "Sem dado de cobertura" : "Nenhuma ERB no recorte")
      : `${formatar(valor, metrica)} ${unidades[metrica]}`;
    // na metrica de quantidade o numero de ERBs ja e o valor em destaque
    const repetido = metrica === "sites" && valor !== null;
    const titulo = repetido ? nomeDaArea(codigo)
      : `${nomeDaArea(codigo)} · ${formatarInteiro(area.recorte)} ERBs`;
    return [titulo, texto];
  }, [areas, valores, metrica, medida, sinal, nomeDaArea]);

  const mudar = useCallback((mudancas: Partial<Filtros>) => {
    setFiltros((f) => ({ ...f, ...mudancas }));
    setSelecao([]);
  }, []);

  const escolherSites = useCallback((indices: number[]) => {
    setSelecao(indices);
    if (window.matchMedia(TELA_ESTREITA).matches) setFiltrosAbertos(false);
  }, []);

  const escolherArea = useCallback((codigo: string) => {
    // cada clique desce um nivel: estado, municipios dele, sites do municipio
    if (nivel === "uf") mudar({ uf: indiceUf.get(codigo) ?? "", municipio: "" });
    else mudar({ municipio: codigo });
    setEscolhaNivel(nivel === "uf" ? "municipio" : "pontos");
  }, [nivel, indiceUf, mudar]);

  const buscarEstacao = useCallback(async (estacao: string) => {
    const site = (await carregarEstacoes()).get(estacao);
    if (site === undefined) return false;
    // os filtros sao limpos para o site nao ficar escondido
    setFiltros({ ...FILTROS_INICIAIS, municipio: dados.municipios[dados.sites.mun[site]].codigo });
    setEscolhaNivel("pontos");
    setAba("mapa");
    setSelecao(sitesDoLocal(dados.sites, site));
    setFoco({ site, estacao });
    if (window.matchMedia(TELA_ESTREITA).matches) setFiltrosAbertos(false);
    return true;
  }, [dados]);

  // mantem operadora e tecnologia; os outros filtros de local esconderiam o municipio
  const irParaMunicipio = useCallback((municipio: string) => {
    mudar({ regiao: "", uf: "", municipio, topN: 0 });
    setEscolhaNivel("pontos");
    setAba("mapa");
  }, [mudar]);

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
  const [download, setDownload] = useState<Andamento | null>(null);
  const exportando = download?.fase === "baixando" || download?.fase === "montando";
  // o aviso de arquivo entregue some sozinho; o de erro fica ate ser fechado
  useEffect(() => {
    if (download?.fase !== "pronto") return;
    const espera = setTimeout(() => setDownload(null), 10_000);
    return () => clearTimeout(espera);
  }, [download]);
  useEffect(() => {
    if (!aviso) return;
    const espera = setTimeout(() => setAviso(""), 5000);
    return () => clearTimeout(espera);
  }, [aviso]);

  // link de um site (?estacao=...): lido na abertura, antes de o endereco ser reescrito
  const [estacaoDoLink] = useState(() => estacaoDoEndereco(window.location.search));
  const [erroDoLink, setErroDoLink] = useState("");
  useEffect(() => {
    if (!estacaoDoLink) return;
    buscarEstacao(estacaoDoLink)
      .then((achou) => !achou && setErroDoLink(`A estação ${estacaoDoLink} do link não está nesta base.`))
      .catch((e: Error) => setErroDoLink(`Não foi possível abrir a ERB do link: ${e.message}`));
  }, [estacaoDoLink, buscarEstacao]);

  // Esc fecha o que estiver por cima: o detalhe e, no celular, os filtros (o menu cuida de si)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || menuAberto) return;
      // em um campo de busca preenchido, Esc apenas limpa o texto
      if (e.target instanceof HTMLInputElement && e.target.type === "search" && e.target.value) return;
      if (selecao.length) setSelecao([]);
      else if (estreita && filtrosAbertos) setFiltrosAbertos(false);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [selecao, estreita, filtrosAbertos, menuAberto]);

  const copiarLink = () => {
    navigator.clipboard.writeText(window.location.href)
      .then(() => setAviso("Link copiado."))
      .catch(() => setAviso("Não foi possível copiar. Copie o endereço da barra do navegador."));
  };

  const exportar = async () => {
    if (exportando) return;
    setMenuAberto(false);
    setDownload({ fase: "montando" });
    try {
      let nome = "erbs.csv";
      let linhas = resultado.pontos;
      let unidadeDoArquivo = "pontos";
      let conteudo: string;
      if (comparativo) {
        [nome, linhas, unidadeDoArquivo] = ["comparativo-operadoras.csv", comparativo.operadoras.length, "operadoras"];
        conteudo = csvDoComparativo(dados, comparativo, municipiosNoLocal);
      } else if (lacunas) {
        [nome, linhas, unidadeDoArquivo] = [`lacunas-${lacuna}.csv`, lacunas.linhas.length, "municípios"];
        conteudo = csvDasLacunas(dados, lacunas, lacuna);
      } else {
        conteudo = await csvDosSites(dados, resultado.indices, setDownload);
      }
      const bytes = baixar(nome, conteudo);
      setDownload({ fase: "pronto", nome, bytes, linhas, unidade: unidadeDoArquivo });
    } catch (e) {
      setDownload({ fase: "erro", mensagem: (e as Error).message });
    }
  };

  const abrirNoMapa = useCallback((codigo: string) => {
    mudar({ municipio: codigo });
    setEscolhaNivel("pontos");
    setAba("mapa");
  }, [mudar]);

  const sobre = aba === "sobre";
  const abrirAba = (a: Aba) => {
    setAba(a);
    setSelecao([]);
    setMenuAberto(false);
    if (window.matchMedia(TELA_ESTREITA).matches) setFiltrosAbertos(false);
  };

  const quantidade = comparativo ? comparativo.operadoras.length
    : lacunas ? lacunas.linhas.length : resultado.pontos;
  const unidade = comparativo ? "operadoras" : lacunas ? "municípios" : "pontos";

  const atualizacao = dados.meta.atualizacaoAnatel
    ? new Date(dados.meta.atualizacaoAnatel).toLocaleDateString("pt-BR") : "não informada";

  const filtrosAtivos = [
    filtros.operadoras.length, filtros.geracoes, filtros.regiao || filtros.uf || filtros.municipio, filtros.topN,
  ].filter(Boolean).length;

  const limparFiltros = () => mudar(FILTROS_INICIAIS);
  // atalho fora do painel: aparece quando ha filtros e o painel nao esta a vista
  const atalhoDeLimpar = filtrosAtivos > 0 && !filtrosAbertos && (
    <button type="button" className="limpar-atalho" onClick={limparFiltros}>
      <span aria-hidden="true">×</span>
      Limpar filtros <b>{filtrosAtivos}</b>
    </button>
  );

  const totais = (
    <dl className="totais">
      <div>
        <dd><Numero valor={resultado.total} formatar={formatarInteiro} /></dd>
        <dt title="Estações rádio base licenciadas na Anatel">ERBs</dt>
      </div>
      <div><dd><Numero valor={resultado.locais} formatar={formatarInteiro} /></dd><dt>locais físicos</dt></div>
      <div>
        <dd><Numero valor={resultado.municipiosComSite} formatar={formatarInteiro} /></dd>
        <dt>de {formatarInteiro(resultado.municipiosNoFiltro)} municípios</dt>
      </div>
      <div>
        <dd>
          {resultado.total
            ? <Numero valor={resultado.com5g / resultado.total} formatar={formatarPercentual} /> : "–"}
        </dd>
        <dt>com 5G</dt>
      </div>
    </dl>
  );

  const acoes = (
    <div className="acoes">
      <span role="status">{aviso}</span>
      <button type="button" onClick={copiarLink} title="Copiar o link desta tela">
        <Icone nome="link" /><span>Copiar link</span>
      </button>
      {!sobre && (
        <button type="button" onClick={exportar}
          title={`Exportar CSV (${formatarInteiro(quantidade)} ${unidade})`}
          disabled={exportando || quantidade === 0 || filtros !== adiados}>
          {exportando ? <i className="giro" aria-hidden="true" /> : <Icone nome="baixar" />}
          <span>{exportando ? "Gerando…" : `CSV (${formatarInteiro(quantidade)} ${unidade})`}</span>
        </button>
      )}
    </div>
  );

  const classes = ["app", filtrosAbertos && !sobre ? "com-filtros" : ""].join(" ");
  // paineis continuam na tela enquanto animam a saida
  const painelDeFiltros = usePresenca(filtrosAbertos && !sobre ? true : null);
  const detalhe = usePresenca(selecao.length > 0 ? selecao : null);
  const avisoDeDownload = usePresenca(download);

  return (
    <div className={classes}>
      {aba === "mapa" && (
        <button type="button" className="pular"
          onClick={() => document.getElementById("busca-principal")?.focus()}>
          Ir para a busca
        </button>
      )}
      <Menu aba={aba} gaveta={estreita} aberta={menuAberto} aoFechar={() => setMenuAberto(false)}
        filtrosAbertos={filtrosAbertos && !sobre} filtrosAtivos={filtrosAtivos}
        aoAlternarFiltros={() => abrirFiltros(!filtrosAbertos)} aoAbrir={abrirAba} extras={acoes} />

      {painelDeFiltros.valor && (
        <PainelFiltros saindo={painelDeFiltros.saindo} operadoras={dados.meta.operadoras} municipios={dados.municipios}
          porOperadora={resultado.porOperadora} filtros={filtros} aoMudar={mudar}
          aoRecolher={() => abrirFiltros(false)} total={resultado.total} ativos={filtrosAtivos}
          rodape={<>Anatel: ERBs de {atualizacao}, cobertura de {dados.cobertura.periodo.replace("-", "/")} ·
            População IBGE {dados.meta.anoPopulacao}</>} />
      )}

      <main className="centro">
        <h1 className="so-leitor">ERBs de telefonia móvel no Brasil</h1>

        {/* o mapa fica montado (so invisivel) para manter a posicao ao trocar de aba */}
        <div className={aba === "mapa" ? "vista-mapa" : "vista-mapa oculta"}>
          <div className={selecao.length > 0 ? "area-mapa com-detalhe" : "area-mapa"}>
            <Mapa dados={dados} filtros={adiados} nivel={nivel} coloracao={coloracao}
              descreverArea={descreverArea} aoEscolherArea={escolherArea}
              aoEscolherSites={escolherSites} simbolos={simbolos} selecao={selecao}
              foco={foco} aoDesenhar={aoDesenhar} />

            {porOperadora && (
              <MapasPorOperadora dados={dados} filtros={adiados}
                aoEscolherUf={(uf) => mudar({ uf, municipio: "" })} />
            )}

            <div className="controles">
              <div className="linha-da-busca">
                <BotaoDoMenu aoAbrir={() => setMenuAberto(true)} />
                <Busca municipios={dados.municipios} aoBuscarEstacao={buscarEstacao}
                  aoEscolherMunicipio={irParaMunicipio} />
              </div>
              <div className="grupo niveis" role="group" aria-label="Nível do mapa">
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
              {atalhoDeLimpar}
            </div>

            <div className="canto-direito">
              {aba === "mapa" && acoes}
              {!porOperadora && nivel !== "pontos" && destaques.length > 0 && (
                <details className="tabela">
                  <summary>
                    10 {nivel === "uf" ? "estados" : "municípios"} com {medida ? "menor cobertura" : "maior valor"}
                  </summary>
                  <table>
                    <thead><tr><th>Local</th><th>{METRICAS[metrica]}</th><th>ERBs</th></tr></thead>
                    <tbody>
                      {destaques.map((d) => (
                        <tr key={d.codigo}>
                          <td><button type="button" onClick={() => escolherArea(d.codigo)}>
                            {nomeDaArea(d.codigo)}</button></td>
                          <td>{formatar(d.valor, metrica)}</td>
                          <td>{formatarInteiro(d.sites)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              )}
            </div>

            <div className="rodape-mapa">
              {!porOperadora && (
                // no celular a legenda comeca fechada; a chave reabre ao mudar de tela
                <details className="legenda" key={estreita ? "estreita" : "larga"} open={!estreita}>
                  <summary>Legenda</summary>
                  <div className="itens">
                    {nivel === "pontos" ? (
                      <>
                        <strong>Operadora</strong>
                        {["VIVO", "TIM", "CLARO"].map((o) => (
                          <span key={o}><i style={{ background: corDaOperadora(o, paleta) }} />{o}</span>
                        ))}
                        <span><i style={{ background: paleta.outras }} />Demais</span>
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
                        <span><i style={{ background: paleta.semSite }} />Sem ERB no recorte</span>
                      </>
                    ) : (
                      <>
                        <strong>{METRICAS[metrica]}{medida && ` (${SINAIS[sinal]})`}</strong>
                        {rotulosDasClasses(limites, (v) => formatar(v, metrica), metrica === "sites").map((rotulo, i) => (
                          <span key={limites[i]}><i style={{ background: coloracao.cores[i] }} />{rotulo}</span>
                        ))}
                        <span><i style={{ background: paleta.semSite }} />{medida ? "Sem dado" : "Sem ERB no recorte"}</span>
                        {medida && (
                          <small>
                            {nomesMarcados.length > 1 ? "Maior valor entre as marcadas. " : ""}
                            Não usa o filtro de tecnologia.
                          </small>
                        )}
                      </>
                    )}
                  </div>
                </details>
              )}
              {totais}
              <button type="button" className="botao-filtros" onClick={() => abrirFiltros(true)}>
                <Icone nome="filtro" />
                Filtros{filtrosAtivos > 0 && <b>{filtrosAtivos}</b>}
              </button>
            </div>

            {resultado.total === 0 && <p className="aviso">Nenhuma ERB atende a esta combinação de filtros.</p>}
            {erroDoLink && selecao.length === 0 && <p className="aviso" role="alert">{erroDoLink}</p>}
            {detalhe.valor && <DetalheSites dados={dados} indices={detalhe.valor} saindo={detalhe.saindo}
              destaque={foco?.estacao} aoFechar={() => setSelecao([])} />}
          </div>
        </div>

        {(comparativo || lacunas) && (
          <div className="relatorio" key={aba}>
            <div className="relatorio-topo">
              <BotaoDoMenu aoAbrir={() => setMenuAberto(true)} />
              {totais}{atalhoDeLimpar}{acoes}
              <button type="button" className="botao-filtros" onClick={() => abrirFiltros(true)}>
                <Icone nome="filtro" />
                Filtros{filtrosAtivos > 0 && <b>{filtrosAtivos}</b>}
              </button>
            </div>
            {comparativo && (
              <VistaComparativo operadoras={dados.meta.operadoras} comparativo={comparativo}
                marcadas={adiados.operadoras} cobertura={dados.cobertura}
                municipiosNoLocal={municipiosNoLocal} />
            )}
            {lacunas && (
              <VistaLacunas operadoras={dados.meta.operadoras} municipios={dados.municipios}
                lacunas={lacunas} tipo={lacuna} aoMudarTipo={setLacuna} aoAbrir={abrirNoMapa}
                periodo={dados.cobertura.periodo} marcadas={nomesMarcados} />
            )}
          </div>
        )}

        {avisoDeDownload.valor && (
          <AvisoDeDownload andamento={avisoDeDownload.valor} saindo={avisoDeDownload.saindo}
            aoFechar={() => setDownload(null)} aoTentarDeNovo={exportar} />
        )}

        {sobre && (
          <>
            <VistaSobre dados={dados} />
            <div className="menu-no-sobre"><BotaoDoMenu aoAbrir={() => setMenuAberto(true)} /></div>
          </>
        )}
      </main>
    </div>
  );
}
