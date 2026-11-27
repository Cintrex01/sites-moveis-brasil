"use client";

import * as maplibre from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { Dados, Malha } from "../lib/dados.ts";
import type { Filtros, Resultado } from "../lib/filtro.ts";
import { centro, escalasDosPontos } from "../lib/geo.ts";
import { COR_OUTRAS, COR_SEM_SITE, corDaOperadora } from "../lib/visual.ts";

maplibre.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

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
  resultado: Resultado;
  nivel: Nivel;
  coloracao: Coloracao;
  simbolos: Simbolos | null;
  selecao: number[]; // sites com o detalhe aberto
  foco: { site: number } | null; // site a centralizar
  descreverArea: (codarea: string) => [string, string] | null; // [titulo, valor]
  aoMudarZoom: (zoom: number) => void;
  aoEscolherArea: (codarea: string) => void;
  aoEscolherSites: (indices: number[]) => void;
}

const ESTILO = "https://tiles.openfreemap.org/styles/positron";
const BRASIL: maplibre.LngLatBoundsLike = [[-74, -34], [-34.5, 5.5]];
const VAZIO: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const AREAS = ["uf", "municipio"] as const;
const FOLGA_DO_CLIQUE = 14; // pixels ao redor do ponteiro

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

/** O site mais proximo do ponteiro e os que estao praticamente no mesmo lugar. */
function sitesProximos(mapa: maplibre.Map, dados: Dados, em: maplibre.Point): number[] {
  const f = FOLGA_DO_CLIQUE;
  const encontrados = mapa.queryRenderedFeatures([[em.x - f, em.y - f], [em.x + f, em.y + f]],
    { layers: ["pontos"] });
  const candidatos = [...new Set(encontrados.map((x) => Number(x.properties.i)))]
    .map((i) => ({ i, tela: mapa.project([dados.sites.lon[i], dados.sites.lat[i]]) }))
    .sort((a, b) => a.tela.dist(em) - b.tela.dist(em));
  if (candidatos.length === 0) return [];
  const alvo = candidatos[0].tela;
  return candidatos.filter((c) => c.tela.dist(alvo) <= 4).map((c) => c.i)
    .sort((a, b) => dados.sites.op[a] - dados.sites.op[b]);
}

export default function Mapa(props: Props) {
  const { dados, filtros, resultado, nivel, coloracao, simbolos, selecao, foco } = props;
  const recipiente = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<maplibre.Map | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState("");
  // os eventos do mapa sao registrados uma vez e leem sempre as props atuais
  const atuais = useRef(props);
  atuais.current = props;

  useEffect(() => {
    const mapa = new maplibre.Map({
      container: recipiente.current!,
      style: ESTILO,
      bounds: BRASIL,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true, customAttribution: "Dados: Anatel e IBGE" },
    });
    mapa.touchZoomRotate.disableRotation();
    mapa.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
    const dica = new maplibre.Popup({ closeButton: false, closeOnClick: false, offset: 10 });

    mapa.on("error", (e) => {
      if (!mapa.isStyleLoaded()) setErro(`Falha ao carregar o mapa base: ${e.error.message}`);
    });
    mapa.on("zoomend", () => atuais.current.aoMudarZoom(mapa.getZoom()));

    mapa.on("load", () => {
      // as camadas entram abaixo dos nomes de cidades do mapa base
      const rotulos = mapa.getStyle().layers.find((l) => l.type === "symbol")?.id;
      const fontes = { uf: dados.malhaUfs, municipio: dados.malhaMunicipios };
      for (const id of AREAS) {
        mapa.addSource(id, { type: "geojson", data: fontes[id], promoteId: "codarea" });
        mapa.addLayer({ id: `${id}-fundo`, type: "fill", source: id, paint: { "fill-opacity": 0 } }, rotulos);
        mapa.addLayer({
          id: `${id}-borda`,
          type: "line",
          source: id,
          paint: {
            "line-color": "#ffffff",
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
        paint: { "line-color": "#0b0b0b", "line-width": 1.5 },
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
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 1,
        },
      });

      mapa.addSource("pontos", { type: "geojson", data: VAZIO });
      // raio cresce com o zoom; "escala" abre os aneis dos sites no mesmo local
      const raio = (r: number): maplibre.ExpressionSpecification => ["*", r, ["get", "escala"]];
      mapa.addLayer({
        id: "pontos",
        type: "circle",
        source: "pontos",
        layout: { "circle-sort-key": ["get", "ordem"] },
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"],
            4, raio(1.3), 8, raio(2.5), 12, raio(5), 16, raio(9)],
          "circle-color": ["get", "cor"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 8, 0, 12, 1.5],
        },
      });

      mapa.addSource("marcador", { type: "geojson", data: VAZIO });
      mapa.addLayer({
        id: "marcador",
        type: "circle",
        source: "marcador",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 9, 12, 16, 16, 30],
          "circle-opacity": 0,
          "circle-stroke-color": "#0b0b0b",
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
            municipios[sites.mun[i]].nome, indices.map((x) => meta.operadoras[sites.op[x]]).join(" · ")))
          .addTo(mapa);
      });
      mapa.on("click", (e) => {
        if (!naVisaoDeSites()) return;
        const indices = sitesProximos(mapa, atuais.current.dados, e.point);
        if (indices.length) atuais.current.aoEscolherSites(indices);
      });

      mapaRef.current = mapa;
      atuais.current.aoMudarZoom(mapa.getZoom());
      setPronto(true);
    });

    return () => {
      mapaRef.current = null;
      mapa.remove();
    };
  }, [dados]);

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
    mapa.setPaintProperty("uf-borda", "line-color", comAreaClara ? "#8f8d85" : "#ffffff");
    mapa.setPaintProperty("municipio-borda", "line-color", simbolos ? "#aeaca1" : "#ffffff");
    if (nivel === "pontos") return;
    mapa.removeFeatureState({ source: nivel });
    for (const [codigo, classe] of coloracao.classes) {
      mapa.setFeatureState({ source: nivel, id: codigo }, { classe });
    }
    const cores = coloracao.cores.flatMap((cor, i) => [i, cor]);
    const porClasse = cores.length
      ? ["match", ["feature-state", "classe"], -1, COR_SEM_SITE, ...cores, COR_SEM_SITE]
      : COR_SEM_SITE;
    mapa.setPaintProperty(`${nivel}-fundo`, "fill-color",
      porClasse as maplibre.ExpressionSpecification);
    // area fora do filtro (sem classe) fica transparente
    mapa.setPaintProperty(`${nivel}-fundo`, "fill-opacity",
      ["case", ["==", ["feature-state", "classe"], null], 0, 0.85]);
  }, [pronto, nivel, coloracao, simbolos]);

  // circulos proporcionais
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    const features: GeoJSON.Feature[] = [];
    if (simbolos && nivel !== "pontos") {
      const malha = nivel === "uf" ? dados.malhaUfs : dados.malhaMunicipios;
      for (const f of malha.features) {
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
  }, [pronto, nivel, simbolos, dados]);

  // pontos
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    mapa.setLayoutProperty("pontos", "visibility", nivel === "pontos" ? "visible" : "none");
    mapa.setLayoutProperty("marcador", "visibility", nivel === "pontos" ? "visible" : "none");
    if (nivel !== "pontos") return;
    const { sites, meta } = dados;
    const cores = meta.operadoras.map(corDaOperadora);
    const escalas = escalasDosPontos(sites, resultado.indices);
    fonte(mapa, "pontos").setData({
      type: "FeatureCollection",
      features: resultado.indices.map((i) => {
        const escala = escalas.get(i)!;
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [sites.lon[i], sites.lat[i]] },
          properties: {
            i,
            cor: cores[sites.op[i]] ?? COR_OUTRAS,
            escala,
            // aneis maiores por baixo; entre vizinhos a ordem e embaralhada, sem favorecer operadora
            ordem: -escala + ((i * 0.618034) % 1) * 0.1,
          },
        };
      }),
    });
  }, [pronto, nivel, resultado, dados]);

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

  // aproxima o mapa quando a selecao geografica muda
  const { regiao, uf, municipio } = filtros;
  const primeiraVez = useRef(true);
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa) return;
    mapa.setFilter("selecao", ["==", ["get", "codarea"], municipio]);
    if (primeiraVez.current && !regiao && !uf && !municipio) {
      primeiraVez.current = false;
      return;
    }
    primeiraVez.current = false;
    let alvo: Malha["features"] = [];
    if (municipio) {
      alvo = dados.malhaMunicipios.features.filter((f) => f.properties.codarea === municipio);
    } else if (uf || regiao) {
      // os dois primeiros digitos do codigo do municipio identificam a UF
      const codigos = new Set(dados.municipios
        .filter((m) => (uf ? m.uf === uf : m.regiao === regiao))
        .map((m) => m.codigo.slice(0, 2)));
      alvo = dados.malhaUfs.features.filter((f) => codigos.has(f.properties.codarea));
    }
    mapa.fitBounds(limites(alvo) ?? BRASIL, { padding: 40, duration: 700, maxZoom: 12 });
  }, [pronto, regiao, uf, municipio, dados]);

  // centraliza o site buscado; vem depois do efeito acima para prevalecer sobre ele
  const focoAtendido = useRef<Props["foco"]>(null);
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !foco || focoAtendido.current === foco) return;
    const { sites, municipios } = dados;
    // os filtros chegam atrasados: espera o municipio do site estar selecionado
    if (municipios[sites.mun[foco.site]].codigo !== municipio) return;
    focoAtendido.current = foco;
    // em telas largas o painel de detalhes cobre a direita do mapa
    const largura = mapa.getContainer().clientWidth;
    mapa.flyTo({
      center: [sites.lon[foco.site], sites.lat[foco.site]],
      zoom: 16,
      offset: [largura > 600 ? -170 : 0, 0],
      duration: 1200,
    });
  }, [pronto, foco, municipio, dados]);

  // com um estado ou municipio selecionado, troca os contornos dessa UF pelos detalhados
  const ufDetalhada = uf || dados.municipios.find((m) => m.codigo === municipio)?.uf || "";
  useEffect(() => {
    const mapa = mapaRef.current;
    if (!pronto || !mapa || !ufDetalhada) return;
    let ativo = true;
    fetch(`/data/malha_uf/${ufDetalhada}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Malha>) : Promise.reject(new Error(String(r.status)))))
      .then((detalhada) => {
        if (!ativo || !mapaRef.current) return;
        const trocadas = new Map(detalhada.features.map((f) => [f.properties.codarea, f]));
        fonte(mapa, "municipio").setData({
          type: "FeatureCollection",
          features: dados.malhaMunicipios.features.map((f) => trocadas.get(f.properties.codarea) ?? f),
        });
      })
      .catch(() => {}); // sem o arquivo, ficam os contornos simplificados
    return () => {
      ativo = false;
      if (mapaRef.current) fonte(mapa, "municipio").setData(dados.malhaMunicipios);
    };
  }, [pronto, ufDetalhada, dados]);

  return (
    <div className="mapa">
      <div ref={recipiente} className="mapa-tela" />
      {erro && <p className="aviso" role="alert">{erro}</p>}
    </div>
  );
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
