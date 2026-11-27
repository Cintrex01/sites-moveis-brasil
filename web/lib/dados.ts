import type { FeatureCollection, Geometry } from "geojson";
import { indiceDeEstacoes } from "./busca.ts";
import type { Cobertura } from "./cobertura.ts";
import type { Municipio, Sites } from "./filtro.ts";

export interface Meta {
  operadoras: string[];
  inicioUf: Record<string, number>;
  totalSites: number;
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
  malhaMunicipios: Malha;
  cobertura: Cobertura;
}

export interface Detalhe {
  estacoes: string[];
  faixas: string[]; // "4G:700"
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

export async function carregarDados(): Promise<Dados> {
  const [meta, sites, municipios, malhaUfs, malhaMunicipios, cobertura] = await Promise.all([
    ler<Meta>("/data/meta.json"),
    ler<Sites>("/data/sites.json"),
    ler<Municipio[]>("/data/municipios.json"),
    ler<Malha>("/data/malha_ufs.geojson"),
    ler<Malha>("/data/malha_municipios.geojson"),
    ler<Cobertura>("/data/cobertura.json"),
  ]);
  return { meta, sites, municipios, malhaUfs, malhaMunicipios, cobertura };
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

const detalhesPorUf = new Map<string, Promise<Detalhe[]>>();

export async function carregarDetalhe(meta: Meta, uf: string, indice: number): Promise<Detalhe> {
  let pedido = detalhesPorUf.get(uf);
  if (!pedido) {
    pedido = ler<Detalhe[]>(`/data/detalhes/${uf}.json`);
    detalhesPorUf.set(uf, pedido);
    pedido.catch(() => detalhesPorUf.delete(uf));
  }
  return (await pedido)[indice - meta.inicioUf[uf]];
}
