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

export interface Detalhe {
  estacoes: string[];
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
