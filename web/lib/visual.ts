import type { Tema } from "./tema.ts";

type Ajuste = [camada: string, propriedade: "fill-color" | "line-color" | "text-color", cor: string];

export interface Paleta {
  operadoras: Record<string, string>;
  outras: string;
  rampa: string[]; // um so tom, da classe menor para a maior
  semSite: string;
  simbolo: string; // circulos proporcionais com varias operadoras
  areaNeutra: string;
  mapa: {
    estilo: string; // mapa de fundo
    divisa: string; // entre areas coloridas
    divisaDeUf: string; // sobre fundo claro ou neutro
    divisaDeMunicipio: string;
    contorno: string; // area selecionada e marcador
    bordaDoPonto: string;
    ajustes: Ajuste[]; // sobre o mapa de fundo
  };
}

// o estilo escuro original deixa ruas, rios e nomes quase invisiveis
const pintar = (propriedade: Ajuste[1], cor: string, ...camadas: string[]) =>
  camadas.map((camada): Ajuste => [camada, propriedade, cor]);
const AJUSTES_DO_ESCURO = [
  ...pintar("fill-color", "#16202c", "water"),
  ...pintar("line-color", "#16202c", "waterway"),
  ...pintar("line-color", "#32322e", "highway_path", "highway_minor"),
  ...pintar("line-color", "#46453f", "highway_major_inner", "highway_major_subtle"),
  ...pintar("line-color", "#56544b", "highway_motorway_inner", "highway_motorway_subtle"),
  ...pintar("line-color", "#4c4b46", "boundary_state", "boundary_country_z0-4", "boundary_country_z5-"),
  ...pintar("text-color", "#b4b2aa", "place_city", "place_city_large", "place_town"),
  ...pintar("text-color", "#94928a", "place_village", "place_suburb", "place_other", "place_state",
    "place_country_major", "place_country_minor", "place_country_other"),
  ...pintar("text-color", "#8d8b84", "highway_name_other", "highway_name_motorway"),
  ...pintar("text-color", "#7f93ad", "water_name"),
];

// cores de operadora validadas para daltonismo em cada tema: roxo, laranja e azul; demais em cinza
export const PALETAS: Record<Tema, Paleta> = {
  claro: {
    operadoras: { VIVO: "#b0359c", CLARO: "#eb6834", TIM: "#2a78d6" },
    outras: "#6f6d67",
    rampa: ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#104281"],
    semSite: "#d8d6ce",
    simbolo: "#3d4a5c",
    areaNeutra: "#f4f3ee",
    mapa: {
      estilo: "https://tiles.openfreemap.org/styles/positron",
      divisa: "#ffffff",
      divisaDeUf: "#8f8d85",
      divisaDeMunicipio: "#aeaca1",
      contorno: "#0b0b0b",
      bordaDoPonto: "#ffffff",
      ajustes: [],
    },
  },
  escuro: {
    operadoras: { VIVO: "#c057ac", CLARO: "#d95926", TIM: "#3987e5" },
    outras: "#8f8d86",
    // no escuro o valor maior e o mais claro, para se destacar do fundo
    rampa: ["#1c5cab", "#2a78d6", "#5598e7", "#86b6ef", "#b7d3f6"],
    semSite: "#33332f",
    simbolo: "#a9b6c9",
    areaNeutra: "#1f1f1e",
    mapa: {
      estilo: "https://tiles.openfreemap.org/styles/dark",
      divisa: "#121211",
      divisaDeUf: "#6a6964",
      divisaDeMunicipio: "#45443f",
      contorno: "#f0efec",
      bordaDoPonto: "#0c0c0c",
      ajustes: AJUSTES_DO_ESCURO,
    },
  },
};

export const corDaOperadora = (nome: string, paleta: Paleta) => paleta.operadoras[nome] ?? paleta.outras;

/** Espalha n classes pela rampa, mantendo os extremos. */
export const coresDasClasses = (n: number, { rampa }: Paleta) =>
  Array.from({ length: n }, (_, i) => rampa[n === 1 ? 2 : Math.round((i * (rampa.length - 1)) / (n - 1))]);

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percentual = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export const formatarInteiro = (v: number) => inteiro.format(v);
export const formatarPercentual = (v: number) => percentual.format(v);
