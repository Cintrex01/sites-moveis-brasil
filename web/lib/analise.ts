// Comparativo entre operadoras e analise de lacunas (logica pura).
// Nos nomes deste arquivo, "sites" sao ERBs (estacoes): cada ERB e filtrada pelas proprias tecnologias.
import {
  GERACOES,
  atendeGeografia,
  atendeTecnologia,
  type Filtros,
  type Municipio,
  type Sites,
} from "./filtro.ts";
import type { Sinal } from "./cobertura.ts";

const BIT_4G = 4;
const BIT_5G = 8;

export interface LinhaOperadora {
  operadora: number;
  sites: number; // ERBs no local e na tecnologia
  participacao: number; // sobre as ERBs de todas as operadoras no mesmo recorte
  base: number; // ERBs no local, com qualquer tecnologia
  porGeracao: number[]; // sobre a base, na ordem de GERACOES
  municipios: number; // com ao menos uma ERB no recorte
  municipios5g: number; // com ao menos uma ERB 5G, na base
}

export interface LinhaUf {
  uf: string;
  total: number;
  porOperadora: number[]; // ERBs no recorte
}

export interface Comparativo {
  operadoras: LinhaOperadora[]; // somente as presentes, da maior para a menor
  ufs: LinhaUf[]; // da maior para a menor
  municipiosNoFiltro: number;
}

/** O filtro de operadora nao se aplica: o comparativo sempre mostra todas. */
export function comparar(
  sites: Sites,
  municipios: Municipio[],
  totalOperadoras: number,
  f: Filtros,
): Comparativo {
  const noFiltro = municipios.map((m) => atendeGeografia(m, f));
  const linhas = Array.from({ length: totalOperadoras }, (_, operadora) => ({
    operadora,
    sites: 0,
    base: 0,
    porGeracao: GERACOES.map(() => 0),
    municipios: new Set<number>(),
    municipios5g: new Set<number>(),
  }));
  const ufs = new Map<string, LinhaUf>();
  let total = 0;

  for (let e = 0; e < sites.erbMask.length; e++) {
    const i = sites.erbSite[e];
    const mun = sites.mun[i];
    if (!noFiltro[mun]) continue;
    const linha = linhas[sites.op[i]];
    const mask = sites.erbMask[e];
    linha.base++;
    GERACOES.forEach((g, k) => {
      if (mask & g.bit) linha.porGeracao[k]++;
    });
    if (mask & BIT_5G) linha.municipios5g.add(mun);
    if (!atendeTecnologia(mask, f.geracoes, f.modo)) continue;
    total++;
    linha.sites++;
    linha.municipios.add(mun);
    const sigla = municipios[mun].uf;
    let uf = ufs.get(sigla);
    if (!uf) ufs.set(sigla, (uf = { uf: sigla, total: 0, porOperadora: new Array(totalOperadoras).fill(0) }));
    uf.total++;
    uf.porOperadora[linha.operadora]++;
  }

  return {
    operadoras: linhas
      .filter((l) => l.base > 0)
      .map((l) => ({
        ...l,
        participacao: total ? l.sites / total : 0,
        municipios: l.municipios.size,
        municipios5g: l.municipios5g.size,
      }))
      .sort((a, b) => b.sites - a.sites || b.base - a.base),
    ufs: [...ufs.values()].sort((a, b) => b.total - a.total),
    municipiosNoFiltro: noFiltro.filter(Boolean).length,
  };
}

export interface ParticipacaoNaArea {
  total: number;
  porOperadora: number[];
}

/**
 * ERBs por operadora em cada UF (codigo de 2 digitos) ou municipio. Segue local e tecnologia;
 * o filtro de operadora nao se aplica, para a participacao ser sobre todas.
 */
export function participacaoPorArea(
  sites: Sites,
  municipios: Municipio[],
  totalOperadoras: number,
  f: Filtros,
  porMunicipio: boolean,
): Map<string, ParticipacaoNaArea> {
  const chaves = municipios.map((m) =>
    atendeGeografia(m, f) ? (porMunicipio ? m.codigo : m.codigo.slice(0, 2)) : null);
  const areas = new Map<string, ParticipacaoNaArea>();
  for (let e = 0; e < sites.erbMask.length; e++) {
    const i = sites.erbSite[e];
    const chave = chaves[sites.mun[i]];
    if (chave === null || !atendeTecnologia(sites.erbMask[e], f.geracoes, f.modo)) continue;
    let area = areas.get(chave);
    if (!area) areas.set(chave, (area = { total: 0, porOperadora: new Array(totalOperadoras).fill(0) }));
    area.total++;
    area.porOperadora[sites.op[i]]++;
  }
  return areas;
}

export type TipoLacuna =
  | "sem5g" | "sem4g" | "semSinal5g" | "semSinal4g" | "umaOperadora" | "semSite" | "habitantes";

export const LACUNAS: Record<TipoLacuna, string> = {
  sem5g: "Sem 5G",
  sem4g: "Sem 4G",
  semSinal5g: "População sem sinal 5G",
  semSinal4g: "População sem sinal 4G",
  umaOperadora: "Uma só operadora",
  semSite: "Sem nenhuma ERB",
  habitantes: "Mais habitantes por ERB",
};

/** Tecnologia de cobertura que acompanha cada tipo de lacuna. */
export const SINAL_DA_LACUNA: Record<TipoLacuna, Sinal> = {
  sem5g: "5G",
  sem4g: "4G",
  semSinal5g: "5G",
  semSinal4g: "4G",
  umaOperadora: "Todas",
  semSite: "Todas",
  habitantes: "Todas",
};

/** Cobertura estimada de um municipio; null quando nao ha dado. */
export type ConsultaCobertura = (
  sinal: Sinal,
  municipio: number,
) => { fracao: number; moradores: number } | null;

export interface LinhaLacuna {
  municipio: number; // indice em municipios
  sites: number;
  sites5g: number;
  operadoras: number[]; // presentes no municipio, entre as consideradas
  habitantesPorSite: number | null;
  cobertura: number | null; // fracao dos moradores com sinal
  semSinal: number | null; // moradores sem sinal (base do Censo)
}

export interface Lacunas {
  linhas: LinhaLacuna[];
  populacao: number; // soma dos municipios listados
  semSinal: number; // moradores sem sinal nos municipios listados
  comAlgumSinal: number; // municipios listados com cobertura maior que zero
  municipiosNoFiltro: number;
}

/**
 * O filtro de tecnologia nao se aplica: o tipo de lacuna define a tecnologia.
 * Operadoras marcadas restringem a analise a elas, exceto em "uma so operadora", que conta
 * todas e lista os municipios cuja unica operadora esta entre as marcadas.
 */
export function analisarLacunas(
  sites: Sites,
  municipios: Municipio[],
  f: Filtros,
  tipo: TipoLacuna,
  consultar: ConsultaCobertura = () => null,
): Lacunas {
  const marcadas = new Set(f.operadoras);
  const considerarTodas = tipo === "umaOperadora" || marcadas.size === 0;
  const acumulado = municipios.map((m) =>
    atendeGeografia(m, f) ? { sites: 0, sites4g: 0, sites5g: 0, operadoras: new Set<number>() } : null,
  );

  for (let e = 0; e < sites.erbMask.length; e++) {
    const i = sites.erbSite[e];
    const a = acumulado[sites.mun[i]];
    if (!a || (!considerarTodas && !marcadas.has(sites.op[i]))) continue;
    a.sites++;
    if (sites.erbMask[e] & BIT_4G) a.sites4g++;
    if (sites.erbMask[e] & BIT_5G) a.sites5g++;
    a.operadoras.add(sites.op[i]);
  }

  const linhas: LinhaLacuna[] = [];
  let municipiosNoFiltro = 0;
  let populacao = 0;
  let semSinalTotal = 0;
  let comAlgumSinal = 0;
  acumulado.forEach((a, municipio) => {
    if (!a) return;
    municipiosNoFiltro++;
    const sinal = consultar(SINAL_DA_LACUNA[tipo], municipio);
    const semSinal = sinal ? Math.round((1 - sinal.fracao) * sinal.moradores) : null;
    const entra = {
      sem5g: a.sites5g === 0,
      sem4g: a.sites4g === 0,
      semSinal5g: (semSinal ?? 0) > 0,
      semSinal4g: (semSinal ?? 0) > 0,
      umaOperadora: a.operadoras.size === 1 && (marcadas.size === 0 || marcadas.has([...a.operadoras][0])),
      semSite: a.sites === 0,
      habitantes: a.sites > 0,
    }[tipo];
    if (!entra) return;
    populacao += municipios[municipio].populacao;
    semSinalTotal += semSinal ?? 0;
    if (sinal && sinal.fracao > 0) comAlgumSinal++;
    linhas.push({
      municipio,
      sites: a.sites,
      sites5g: a.sites5g,
      operadoras: [...a.operadoras].sort((x, y) => x - y),
      habitantesPorSite: a.sites ? municipios[municipio].populacao / a.sites : null,
      cobertura: sinal?.fracao ?? null,
      semSinal,
    });
  });

  linhas.sort((x, y) => {
    if (tipo === "habitantes") return y.habitantesPorSite! - x.habitantesPorSite!;
    if (tipo === "semSinal5g" || tipo === "semSinal4g") return y.semSinal! - x.semSinal!;
    return municipios[y.municipio].populacao - municipios[x.municipio].populacao;
  });
  return { linhas, populacao, semSinal: semSinalTotal, comAlgumSinal, municipiosNoFiltro };
}
