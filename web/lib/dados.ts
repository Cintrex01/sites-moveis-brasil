import type { FeatureCollection, Geometry } from "geojson";
import { indiceDeEstacoes } from "./busca.ts";
import type { Cobertura } from "./cobertura.ts";
import type { Emissao } from "./emissoes.ts";
import { prepararSites, type Municipio, type PontosDoArquivo, type Sites } from "./filtro.ts";

export interface Meta {
  operadoras: string[];
  blocoDetalhes: number; // pontos por arquivo de detalhe
  versaoDosPontos: string; // de sites.pmtiles
  totalSites: number; // pontos (operadora + local)
  totalErbs: number;
  temMosaico?: boolean; // a base inclui o Mosaico (altura, azimute, ERBs mais novas)
  versaoDosSetores?: string | null; // de setores.pmtiles; ausente sem o Mosaico
  alturaPorOperadora?: { operadora: string; erbs: number; mediana: number; p10: number; p90: number }[];
  ultimoLicenciamento?: string; // licenciamento mais recente da base, AAAA-MM-DD
  atualizacaoAnatel: string | null;
  anoPopulacao: number;
  qualidade: Record<string, number>; // contagens de data/processed/qualidade.json
}

export type Malha = FeatureCollection<Geometry, { codarea: string }>;

export interface Dados {
  meta: Meta;
  sites: Sites;
  municipios: Municipio[];
  malhaUfs: Malha;
  cobertura: Cobertura;
}

/** O que o Mosaico da Anatel acrescenta a uma ERB; os campos faltam quando ele nao os traz. */
export interface DadosDaErb {
  mos?: 1; // a ERB consta no Mosaico
  alt?: [number, number]; // altura da antena em metros: menor e maior entre os setores
  az?: number[]; // azimute de cada setor, em graus (so quando nao ha o detalhe por setor)
  set?: [number, number, string[]][]; // setores: azimute, abertura do feixe e "tecnologia:frequencia" que saem nele
  pot?: number; // maior potencia de transmissao, em watts
  comp?: string; // compartilhamento de infraestrutura fisica: "sim", "nao" ou "na"
  ran?: 1; // marcada como "Ran Sharing" no tipo de infraestrutura
  parceira?: string; // outra operadora com quem foi licenciada em conjunto
}

export interface Detalhe {
  estacoes: string[];
  erbs: DadosDaErb[]; // na ordem de estacoes
  faixas: string[]; // "4G:700"
  emissoes: Emissao[];
  tipos5g: string[];
  infra: string[];
  primeiro: string;
  ultimo: string;
  endereco: string;
  coordDivergente: boolean;
  foraMunicipio: number; // metros alem do municipio declarado; 0 quando dentro da tolerancia
}

async function ler<T>(caminho: string): Promise<T> {
  const resposta = await fetch(caminho);
  if (!resposta.ok) throw new Error(`${caminho}: HTTP ${resposta.status}`);
  return resposta.json() as Promise<T>;
}

/** `aoAvancar` recebe a fracao dos arquivos ja carregados, de 0 a 1. */
export async function carregarDados(aoAvancar?: (fracao: number) => void): Promise<Dados> {
  let prontos = 0;
  const contar = <T>(pedido: Promise<T>) => pedido.then((v) => {
    aoAvancar?.(++prontos / 5);
    return v;
  });
  const [meta, sites, municipios, malhaUfs, cobertura] = await Promise.all([
    contar(ler<Meta>("/data/meta.json")),
    contar(ler<PontosDoArquivo>("/data/sites.json").then(prepararSites)),
    contar(ler<Municipio[]>("/data/municipios.json")),
    contar(ler<Malha>("/data/malha_ufs.geojson")),
    contar(ler<Cobertura>("/data/cobertura.json")),
  ]);
  return { meta, sites, municipios, malhaUfs, cobertura };
}

let malhaMunicipios: Promise<Malha> | undefined;

export function carregarMalhaMunicipios(): Promise<Malha> {
  if (!malhaMunicipios) {
    malhaMunicipios = ler<Malha>("/data/malha_municipios.geojson");
    malhaMunicipios.catch(() => { malhaMunicipios = undefined; });
  }
  return malhaMunicipios;
}

let estacoes: Promise<Map<string, number>> | undefined;

/** Numero da estacao -> indice do site. */
export function carregarEstacoes(): Promise<Map<string, number>> {
  if (!estacoes) {
    estacoes = ler<string[][]>("/data/estacoes.json").then(indiceDeEstacoes);
    estacoes.catch(() => { estacoes = undefined; });
  }
  return estacoes;
}

const blocos = new Map<number, Promise<Detalhe[]>>();

export async function carregarDetalhe(meta: Meta, indice: number): Promise<Detalhe> {
  const bloco = Math.floor(indice / meta.blocoDetalhes);
  let pedido = blocos.get(bloco);
  if (!pedido) {
    pedido = ler<Detalhe[]>(`/data/detalhes/${bloco}.json`);
    blocos.set(bloco, pedido);
    pedido.catch(() => blocos.delete(bloco));
  }
  return (await pedido)[indice % meta.blocoDetalhes];
}
