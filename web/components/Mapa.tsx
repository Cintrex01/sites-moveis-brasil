"use client";

import * as maplibre from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import { useEffect, useRef, useState } from "react";
import { carregarMalhaMunicipios, type Dados, type Malha } from "../lib/dados.ts";
import { deveEnquadrar, type Filtros, type Local } from "../lib/filtro.ts";
import { centro } from "../lib/geo.ts";
import { pontosProximos } from "../lib/busca.ts";
import { resumoDasOperadoras } from "../lib/dica.ts";
import { escalaDosPontos, filtroDosPontos, ordemDosPontos, TODAS_AS_MASCARAS } from "../lib/pontos.ts";
import { corDaOperadora } from "../lib/visual.ts";
import { useTema } from "./Tema.tsx";
import { TELA_ESTREITA } from "./useTelaEstreita.ts";
import Icone from "./Icone.tsx";
import { useMalhaMunicipios } from "./useMalhaMunicipios.ts";

maplibre.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
// le os blocos de pontos direto de um arquivo, pedindo so os trechos necessarios
maplibre.addProtocol("pmtiles", new Protocol().tile);

export type Nivel = "uf" | "municipio" | "pontos";

/** Classe de cada area visivel: indice da cor, ou -1 para area sem site no recorte. */
export interface Coloracao {
  classes: Map<string, number>; // codarea -> classe
  cores: string[];
}

/** Circulos proporcionais, usados para quantidades (a cor das areas fica para proporcoes). */
export interface Simbolos {
  raios: Map<string, number>; // codarea -> raio em pixels
  cor: string;
}

interface Props {
  dados: Dados;
  filtros: Filtros;
  nivel: Nivel;
  coloracao: Coloracao;
  simbolos: Simbolos | null;
  selecao: number[]; // sites com o detalhe aberto
  foco: { site: number } | null; // site a centralizar
  descreverArea: (codarea: string) => [string, string] | null; // [titulo, valor]
  aoEscolherArea: (codarea: string) => void;
  aoEscolherSites: (indices: number[]) => void;
  aoDesenhar: () => void; // primeiro desenho completo
}

const BRASIL: maplibre.LngLatBoundsLike = [[-74, -34], [-34.5, 5.5]];
const VAZIO: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const AREAS = ["uf", "municipio"] as const;
const FOLGA_DO_CLIQUE = 14; // pixels ao redor do ponteiro

/** Largura coberta pelo painel de filtros, que fica sobre a esquerda do mapa no computador. */
function larguraDosFiltros(mapa: HTMLElement): number {
  return !celular() && mapa.closest(".app.com-filtros") ? 300 : 0;
}

/** Margem ao enquadrar uma area, deixando livres os controles que ficam sobre o mapa. */
const margens = (recipiente: HTMLElement) => {
  if (recipiente.clientHeight <= 500) return 20;
  return celular() ? { top: 130, bottom: 150, left: 24, right: 24 }
    : { top: 120, bottom: 80, left: 40 + larguraDosFiltros(recipiente), right: 40 };
};

const celular = () => window.matchMedia(TELA_ESTREITA).matches;

/** Deslocamento que mantem um site visivel entre os paineis (ou acima do painel, no celular). */
function folgaDoDetalhe(mapa: maplibre.Map): [number, number] {
  const recipiente = mapa.getContainer();
  const { clientWidth, clientHeight } = recipiente;
  if (celular()) return [0, -Math.round(clientHeight * 0.3)];
  if (clientWidth <= 600) return [0, 0];
  return [(larguraDosFiltros(recipiente) - 340) / 2, 0];
}

function limites(features: Malha["features"]): maplibre.LngLatBounds | null {
  const caixa = new maplibre.LngLatBounds();
  const percorrer = (c: unknown): void => {
    const lista = c as unknown[];
    if (typeof lista[0] === "number") caixa.extend(c as [number, number]);
    else lista.forEach(percorrer);
  };
  for (const f of features) if ("coordinates" in f.geometry) percorrer(f.geometry.coordinates);
  return caixa.isEmpty() ? null : caixa;
}

const fonte = (mapa: maplibre.Map, id: string) => mapa.getSource(id) as maplibre.GeoJSONSource;

/**
 * O ponto mais proximo do ponteiro, os que se sobrepõem a ele na tela e os que ficam a poucos metros dele
 * (a mesma torre costuma ter coordenadas diferentes em alguns metros, e no zoom maximo viram pontos separados).
 */
function sitesProximos(mapa: maplibre.Map, dados: Dados, em: maplibre.Point): number[] {
  const f = FOLGA_DO_CLIQUE;
  const encontrados = mapa.queryRenderedFeatures([[em.x - f, em.y - f], [em.x + f, em.y + f]],
    { layers: ["pontos"] });
  const candidatos = [...new Set(encontrados.map((x) => Number(x.properties.i)))]
    .map((i) => ({ i, tela: mapa.project([dados.sites.lon[i], dados.sites.lat[i]]) }))
    .sort((a, b) => a.tela.dist(em) - b.tela.dist(em));
  if (candidatos.length === 0) return [];
  const alvo = candidatos[0].tela;
  const juntos = new Set([
    ...candidatos.filter((c) => c.tela.dist(alvo) <= 4).map((c) => c.i),
    ...pontosProximos(dados.sites, candidatos[0].i),
  ]);
  return [...juntos].sort((a, b) => dados.sites.op[a] - dados.sites.op[b] || a - b);
}

export default function Mapa(props: Props) {
  const { dados, filtros, nivel, coloracao, simbolos, selecao, foco } = props;
  const recipiente = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<maplibre.Map | null>(null);
  const [pronto, setPronto] = useState(false);
  const [desenhado, setDesenhado] = useState(false); // sem o primeiro desenho, um veu cobre o mapa
  const [ocupado, setOcupado] = useState(false); // buscando blocos ou redesenhando
  const jaDesenhado = useRef(false);
  const [erro, setErro] = useState("");
  // os eventos do mapa sao registrados uma vez e leem sempre as props atuais
  const atuais = useRef(props);
  atuais.current = props;
  const { paleta } = useTema();
  // posicao guardada ao recriar o mapa na troca de tema
  const camera = useRef<{ center: maplibre.LngLat; zoom: number } | null>(null);
  // a malha de municipios e grande: fica de fora do mapa nacional
  const { malha, erro: erroDaMalha } = useMalhaMunicipios(
    nivel === "municipio" || filtros.municipio !== "");

  useEffect(() => {
    const mapa = new maplibre.Map({
      container: recipiente.current!,
      style: paleta.mapa.estilo,
      ...(camera.current ?? {
        bounds: BRASIL,
        fitBoundsOptions: { padding: margens(recipiente.current!) },
      }),
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true, customAttribution: "Dados: Anatel e IBGE" },
    });
    mapa.touchZoomRotate.disableRotation();
    mapa.addControl(new maplibre.NavigationControl({ showCompass: false }), "bottom-right");
    const dica = new maplibre.Popup({ closeButton: false, closeOnClick: false, offset: 10 });

    mapa.on("error", (e) => {
      if ((e as { sourceId?: string }).sourceId === "pontos") {
        setErro(`Falha ao carregar os pontos: ${e.error.message}`);
      } else if (!mapa.isStyleLoaded()) setErro(`Falha ao carregar o mapa base: ${e.error.message}`);
    });

    // barra de atividade: so aparece se a espera for perceptivel
    let espera: ReturnType<typeof setTimeout> | undefined;
    mapa.on("dataloading", () => {
      espera ??= setTimeout(() => setOcupado(true), 300);
    });
    mapa.on("idle", () => {
      clearTimeout(espera);
      espera = undefined;
      setOcupado(false);
    });

    // depois do primeiro desenho, adianta o download para a aproximacao nao esperar
    mapa.once("idle", () => void carregarMalhaMunicipios().catch(() => {}));

    // basta o estilo: esperar "load" atrasaria os dados ate o mapa de fundo terminar
    mapa.once("style.load", () => {
      // as camadas entram abaixo dos nomes de cidades do mapa base
      const camadas = mapa.getStyle().layers;
      let ultimaForma = camadas.length - 1;
      while (ultimaForma >= 0 && camadas[ultimaForma].type === "symbol") ultimaForma--;
      const rotulos = camadas[ultimaForma + 1]?.id;
      for (const [camada, propriedade, cor] of paleta.mapa.ajustes) {
        // o estilo e de terceiros: uma camada pode deixar de existir
        if (mapa.getLayer(camada)) mapa.setPaintProperty(camada, propriedade, cor);
      }
      const fontes = { uf: dados.malhaUfs, municipio: VAZIO };
      for (const id of AREAS) {
        mapa.addSource(id, { type: "geojson", data: fontes[id], promoteId: "codarea" });
        mapa.addLayer({ id: `${id}-fundo`, type: "fill", source: id, paint: { "fill-opacity": 0 } }, rotulos);
        mapa.addLayer({
          id: `${id}-borda`,
          type: "line",
          source: id,
          paint: {
            "line-color": paleta.mapa.divisa,
            "line-width": ["case", ["boolean", ["feature-state", "foco"], false], 2.5, id === "uf" ? 1 : 0.4],
          },
        }, rotulos);

        let focado: string | number | undefined;
        const soltar = () => {
          if (focado !== undefined) mapa.setFeatureState({ source: id, id: focado }, { foco: false });
          focado = undefined;
          dica.remove();
          mapa.getCanvas().style.cursor = "";
        };
        mapa.on("mousemove", `${id}-fundo`, (e) => {
          const codigo = e.features?.[0]?.id;
          const texto = codigo === undefined ? null : atuais.current.descreverArea(String(codigo));
          if (!texto) return soltar();
          if (focado !== codigo) {
            soltar();
            focado = codigo;
            mapa.setFeatureState({ source: id, id: codigo! }, { foco: true });
          }
          mapa.getCanvas().style.cursor = "pointer";
          dica.setLngLat(e.lngLat).setDOMContent(conteudoDaDica(...texto)).addTo(mapa);
        });
        mapa.on("mouseleave", `${id}-fundo`, soltar);
        mapa.on("click", `${id}-fundo`, (e) => {
          const codigo = e.features?.[0]?.id;
          if (codigo !== undefined && atuais.current.descreverArea(String(codigo))) {
            soltar();
            atuais.current.aoEscolherArea(String(codigo));
          }
        });
      }

      // contorno do municipio selecionado, inclusive na visao de sites
      mapa.addLayer({
        id: "selecao",
        type: "line",
        source: "municipio",
        filter: ["==", ["get", "codarea"], ""],
        paint: { "line-color": paleta.mapa.contorno, "line-width": 1.5 },
      }, rotulos);

      mapa.addSource("simbolos", { type: "geojson", data: VAZIO });
      mapa.addLayer({
        id: "simbolos",
        type: "circle",
        source: "simbolos",
        // os maiores sao desenhados primeiro, para nao esconder os menores
        layout: { "circle-sort-key": ["-", 0, ["get", "raio"]] },
        paint: {
          "circle-radius": ["get", "raio"],
          "circle-color": ["get", "cor"],
          "circle-opacity": 0.65,
          "circle-stroke-color": paleta.mapa.bordaDoPonto,
          "circle-stroke-width": 1,
        },
      });

      // so baixa blocos quando a camada fica visivel
      mapa.addSource("pontos", {
        type: "vector",
        url: `pmtiles://${window.location.origin}/data/sites.pmtiles?v=${dados.meta.versaoDosPontos}`,
      });
      const cores = dados.meta.operadoras.flatMap((o, i) => [i, corDaOperadora(o, paleta)]);
      mapa.addLayer({
        id: "pontos",
        type: "circle",
        source: "pontos",
        "source-layer": "sites",
        layout: { visibility: "none" },
        paint: {
          "circle-opacity-transition": { duration: 350, delay: 0 },
          "circle-color": ["match", ["get", "op"], ...cores, paleta.outras] as unknown as
            maplibre.ExpressionSpecification,
          "circle-stroke-color": paleta.mapa.bordaDoPonto,
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 0, 12, 1.5],
        },
      });

      // cunhas de direcao das antenas (azimute e abertura), so com o Mosaico e so no zoom alto
      if (dados.meta.versaoDosSetores) {
        mapa.addSource("setores", {
          type: "vector",
          url: `pmtiles://${window.location.origin}/data/setores.pmtiles?v=${dados.meta.versaoDosSetores}`,
        });
        mapa.addLayer({
          id: "setores",
          type: "fill",
          source: "setores",
          "source-layer": "setores",
          minzoom: 14,
          layout: { visibility: "none" },
          paint: {
            "fill-color": ["match", ["get", "op"], ...cores, paleta.outras] as unknown as
              maplibre.ExpressionSpecification,
            "fill-opacity": 0.18,
            "fill-outline-color": paleta.mapa.bordaDoPonto,
          },
        }, "pontos");
      }

      mapa.addSource("marcador", { type: "geojson", data: VAZIO });
      mapa.addLayer({
        id: "marcador",
        type: "circle",
        source: "marcador",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 9, 12, 16, 16, 30],
          "circle-opacity": 0,
          "circle-stroke-color": paleta.mapa.contorno,
          "circle-stroke-width": 2.5,
        },
      });

      const naVisaoDeSites = () => atuais.current.nivel === "pontos";
      mapa.on("mousemove", (e) => {
        if (!naVisaoDeSites()) return;
        const indices = sitesProximos(mapa, atuais.current.dados, e.point);
        mapa.getCanvas().style.cursor = indices.length ? "pointer" : "";
        if (indices.length === 0) {
          dica.remove();
          return;
        }
        const { sites, meta, municipios } = atuais.current.dados;
        const i = indices[0];
        dica.setLngLat([sites.lon[i], sites.lat[i]])
          .setDOMContent(conteudoDaDica(
            nomeDosMunicipios(sites, municipios, indices), resumoDasOperadoras(sites, indices, meta.operadoras)))
          .addTo(mapa);
      });
      mapa.on("click", (e) => {
        if (!naVisaoDeSites()) return;
        const indices = sitesProximos(mapa, atuais.current.dados, e.point);
        if (indices.length) atuais.current.aoEscolherSites(indices);
      });

      mapaRef.current = mapa;
      setPronto(true);
    });

    return () => {
      camera.current = { center: mapa.getCenter(), zoom: mapa.getZoom() };
      mapaRef.current = null;
      clearTimeout(espera);
      jaDesenhado.current = false;
      setPronto(false);
      setDesenhado(false);
      setOcupado(false);
      setErro("");
      mapa.remove();
    };
  }, [dados, paleta]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !malha) return;
    fonte(mapa, "municipio").setData(malha);
  }, [pronto, malha]);

  // cores das areas
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    for (const id of AREAS) {
      const visivel = nivel === id ? "visible" : "none";
      mapa.setLayoutProperty(`${id}-fundo`, "visibility", visivel);
      // as divisas de UF continuam visiveis nos outros niveis, como referencia
      mapa.setLayoutProperty(`${id}-borda`, "visibility", id === "uf" ? "visible" : visivel);
    }
    const comAreaClara = nivel !== "uf" || simbolos !== null;
    const { divisa, divisaDeUf, divisaDeMunicipio } = paleta.mapa;
    mapa.setPaintProperty("uf-borda", "line-color", comAreaClara ? divisaDeUf : divisa);
    mapa.setPaintProperty("municipio-borda", "line-color", simbolos ? divisaDeMunicipio : divisa);
    if (nivel === "pontos") return;
    mapa.removeFeatureState({ source: nivel });
    for (const [codigo, classe] of coloracao.classes) {
      mapa.setFeatureState({ source: nivel, id: codigo }, { classe });
    }
    const cores = coloracao.cores.flatMap((cor, i) => [i, cor]);
    const porClasse = cores.length
      ? ["match", ["feature-state", "classe"], -1, paleta.semSite, ...cores, paleta.semSite]
      : paleta.semSite;
    mapa.setPaintProperty(`${nivel}-fundo`, "fill-color",
      porClasse as maplibre.ExpressionSpecification);
    // area fora do filtro (sem classe) fica transparente
    mapa.setPaintProperty(`${nivel}-fundo`, "fill-opacity",
      ["case", ["==", ["feature-state", "classe"], null], 0, 0.85]);
  }, [pronto, nivel, coloracao, simbolos, paleta]);

  // circulos proporcionais
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    const features: GeoJSON.Feature[] = [];
    if (simbolos && nivel !== "pontos") {
      const areas = nivel === "uf" ? dados.malhaUfs : malha;
      for (const f of areas?.features ?? []) {
        const raio = simbolos.raios.get(f.properties.codarea);
        const posicao = raio ? centro(f.geometry) : null;
        if (!posicao) continue;
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: posicao },
          properties: { raio, cor: simbolos.cor },
        });
      }
    }
    fonte(mapa, "simbolos").setData({ type: "FeatureCollection", features });
  }, [pronto, nivel, simbolos, dados, malha]);

  // pontos: os blocos ja estao prontos, so mudam o filtro e o tamanho dos aneis
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    // ao voltar para os sites, os pontos surgem aos poucos
    const surgindo = nivel === "pontos" && mapa.getLayoutProperty("pontos", "visibility") !== "visible";
    if (surgindo) mapa.setPaintProperty("pontos", "circle-opacity", 0);
    mapa.setLayoutProperty("pontos", "visibility", nivel === "pontos" ? "visible" : "none");
    if (surgindo) requestAnimationFrame(() => mapaRef.current?.setPaintProperty("pontos", "circle-opacity", 1));
    mapa.setLayoutProperty("marcador", "visibility", nivel === "pontos" ? "visible" : "none");
    if (mapa.getLayer("setores")) {
      mapa.setLayoutProperty("setores", "visibility", nivel === "pontos" ? "visible" : "none");
      // cada setor tem o "ms" de uma so ERB: todas as combinacoes possiveis entram na lista
      mapa.setFilter("setores", filtroDosPontos(filtros, TODAS_AS_MASCARAS) as maplibre.FilterSpecification);
    }
    if (nivel !== "pontos") return;
    const escala = escalaDosPontos(filtros, dados.meta.operadoras.length, dados.sites.conjuntos);
    // raio cresce com o zoom; a escala abre os aneis dos pontos no mesmo local
    const raio = (r: number) => ["*", r, escala];
    mapa.setFilter("pontos", filtroDosPontos(filtros, dados.sites.conjuntos) as maplibre.FilterSpecification);
    mapa.setLayoutProperty("pontos", "circle-sort-key",
      ordemDosPontos(escala) as unknown as maplibre.ExpressionSpecification);
    mapa.setPaintProperty("pontos", "circle-radius", ["interpolate", ["linear"], ["zoom"],
      4, raio(1.4), 8, raio(3.4), 12, raio(5.6), 16, raio(9)] as unknown as maplibre.ExpressionSpecification);
  }, [pronto, nivel, filtros, dados]);

  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    fonte(mapa, "marcador").setData({
      type: "FeatureCollection",
      features: selecao.slice(0, 1).map((i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [dados.sites.lon[i], dados.sites.lat[i]] },
        properties: {},
      })),
    });
  }, [pronto, selecao, dados]);

  // no celular, um site tocado na metade de baixo sobe para nao ficar sob o painel
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !selecao.length || !celular()) return;
    const site: [number, number] = [dados.sites.lon[selecao[0]], dados.sites.lat[selecao[0]]];
    const { clientHeight } = mapa.getContainer();
    if (mapa.getBounds().contains(site) && mapa.project(site).y > clientHeight * 0.4) {
      mapa.easeTo({ center: site, offset: folgaDoDetalhe(mapa), duration: 400 });
    }
  }, [pronto, selecao, dados]);

  // aproxima o mapa quando a selecao geografica muda
  const { regiao, uf, municipio } = filtros;
  // ultima selecao atendida: evita reaproximar quando o mapa e apenas recriado
  const localAtendido = useRef<Local>({ regiao: "", uf: "", municipio: "" });
  // so um municipio selecionado depende da malha para aproximar
  const malhaDoAlvo = municipio ? malha : null;
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    mapa.setFilter("selecao", ["==", ["get", "codarea"], municipio]);
    const local = { regiao, uf, municipio };
    if (!deveEnquadrar(localAtendido.current, local)) {
      localAtendido.current = local;
      return;
    }
    let alvo: Malha["features"] = [];
    if (municipio) {
      if (!malhaDoAlvo) return;
      alvo = malhaDoAlvo.features.filter((f) => f.properties.codarea === municipio);
    } else if (uf || regiao) {
      // os dois primeiros digitos do codigo do municipio identificam a UF
      const codigos = new Set(dados.municipios
        .filter((m) => (uf ? m.uf === uf : m.regiao === regiao))
        .map((m) => m.codigo.slice(0, 2)));
      alvo = dados.malhaUfs.features.filter((f) => codigos.has(f.properties.codarea));
    }
    localAtendido.current = local;
    // com o mapa ainda coberto, vai direto: nao ha o que animar
    mapa.fitBounds(limites(alvo) ?? BRASIL,
      { padding: margens(mapa.getContainer()), duration: jaDesenhado.current ? 900 : 0, maxZoom: 12 });
  }, [pronto, regiao, uf, municipio, dados, malhaDoAlvo]);

  // centraliza o site buscado; vem depois do efeito acima para prevalecer sobre ele
  const focoAtendido = useRef<Props["foco"]>(null);
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !foco || focoAtendido.current === foco) return;
    const { sites, municipios } = dados;
    // os filtros chegam atrasados: espera o municipio do site estar selecionado
    if (municipios[sites.mun[foco.site]].codigo !== municipio) return;
    // e a malha, para a aproximacao do municipio nao vir depois e desfazer esta
    if (!malha) return;
    focoAtendido.current = foco;
    mapa.flyTo({
      center: [sites.lon[foco.site], sites.lat[foco.site]],
      zoom: 16,
      offset: folgaDoDetalhe(mapa),
      duration: 1200,
    });
  }, [pronto, foco, municipio, dados, malha]);

  // com um estado ou municipio selecionado, troca os contornos dessa UF pelos detalhados
  const ufDetalhada = uf || dados.municipios.find((m) => m.codigo === municipio)?.uf || "";
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !malha || !ufDetalhada) return;
    let ativo = true;
    fetch(`/data/malha_uf/${ufDetalhada}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Malha>) : Promise.reject(new Error(String(r.status)))))
      .then((detalhada) => {
        if (!ativo || !mapaRef.current) return;
        const trocadas = new Map(detalhada.features.map((f) => [f.properties.codarea, f]));
        fonte(mapa, "municipio").setData({
          type: "FeatureCollection",
          features: malha.features.map((f) => trocadas.get(f.properties.codarea) ?? f),
        });
      })
      .catch(() => {}); // sem o arquivo, ficam os contornos simplificados
    return () => {
      ativo = false;
      if (mapaRef.current) fonte(mapa, "municipio").setData(malha);
    };
  }, [pronto, ufDetalhada, malha]);

  const verBrasil = () => {
    const mapa = mapaRef.current;
    if (mapa) mapa.fitBounds(BRASIL, { padding: margens(mapa.getContainer()), duration: 900 });
  };

  // vem depois dos demais efeitos: o primeiro "idle" ja inclui filtros, cores e enquadramento
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    const terminar = () => {
      jaDesenhado.current = true;
      setDesenhado(true);
      atuais.current.aoDesenhar();
    };
    mapa.once("idle", terminar);
    mapa.triggerRepaint();
    const limite = setTimeout(terminar, 8000);
    return () => {
      clearTimeout(limite);
      mapa.off("idle", terminar);
    };
  }, [pronto]);

  return (
    <div className="mapa">
      <div ref={recipiente} className="mapa-tela" />
      <button type="button" className="ver-brasil" onClick={verBrasil}
        title="Ver o Brasil inteiro, mantendo os filtros">
        <Icone nome="casa" />
        <span><span className="so-leitor">Ver o </span>Brasil</span>
      </button>
      <div className={desenhado || erro ? "veu oculto" : "veu"} aria-hidden="true"><span /></div>
      <div className={ocupado && desenhado ? "atividade ligada" : "atividade"} aria-hidden="true"><span /></div>
      {erro && <p className="aviso" role="alert">{erro}</p>}
      {erroDaMalha && (
        <p className="aviso" role="alert">Não foi possível carregar os contornos dos municípios: {erroDaMalha}</p>
      )}
    </div>
  );
}

/** O municipio do grupo, ou quantos sao quando o grupo cobre mais de um. */
function nomeDosMunicipios(sites: Dados["sites"], municipios: Dados["municipios"], indices: number[]): string {
  const codigos = new Set(indices.map((i) => sites.mun[i]));
  return codigos.size === 1 ? municipios[sites.mun[indices[0]]].nome : `${codigos.size} municípios`;
}

function conteudoDaDica(titulo: string, valor: string): HTMLElement {
  const caixa = document.createElement("div");
  const forte = document.createElement("strong");
  forte.textContent = valor;
  const nome = document.createElement("span");
  nome.textContent = titulo;
  caixa.className = "dica";
  caixa.append(forte, nome);
  return caixa;
}
