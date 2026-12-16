// Logica pura de filtro e agregacao (sem dependencia de React ou do mapa).

export const GERACOES = [
  { nome: "2G", bit: 1 },
  { nome: "3G", bit: 2 },
  { nome: "4G", bit: 4 },
  { nome: "5G", bit: 8 },
] as const;

export type ModoTecnologia = "contem" | "somente" | "sem";

export interface Filtros {
  operadoras: number[]; // vazio = todas
  regiao: string; // "" = todas
  uf: string;
  municipio: string; // codigo IBGE
  topN: number; // 0 = sem limite
  topEscopo: "brasil" | "uf";
  geracoes: number; // mascara de bits; 0 = qualquer tecnologia
  modo: ModoTecnologia;
}

export const FILTROS_INICIAIS: Filtros = {
  operadoras: [],
  regiao: "",
  uf: "",
  municipio: "",
  topN: 0,
  topEscopo: "brasil",
  geracoes: 0,
  modo: "contem",
};

export interface Municipio {
  codigo: string;
  nome: string;
  uf: string;
  regiao: string;
  populacao: number;
  rank: number;
  rankUf: number;
}

/**
 * Colunas paralelas: a posicao i descreve o mesmo ponto em todas. Um ponto e uma operadora em uma
 * coordenada (o "site" da primeira versao); a unidade de contagem da aplicacao e a ERB (estacao),
 * como na Anatel e na Teleco.
 */
export interface PontosDoArquivo {
  lat: number[];
  lon: number[];
  op: number[];
  mask: number[]; // tecnologias do ponto: uniao das suas ERBs
  mun: number[]; // indice em municipios
  local: number[]; // pontos no mesmo local fisico tem o mesmo numero
  n: number[]; // ERBs do ponto
  ms: number[]; // bit m ligado: alguma ERB do ponto tem a mascara de tecnologia m (0 a 15)
  erbMask: number[]; // tecnologias de cada ERB, em fila: as n do ponto 0, as n do ponto 1...
}

export interface Sites extends PontosDoArquivo {
  erbSite: number[]; // ponto de cada ERB, na ordem de erbMask
  conjuntos: number[]; // valores distintos de ms
}

export function prepararSites(p: PontosDoArquivo): Sites {
  const erbSite: number[] = [];
  p.n.forEach((n, i) => { for (let k = 0; k < n; k++) erbSite.push(i); });
  return { ...p, erbSite, conjuntos: [...new Set(p.ms)] };
}

export type Local = Pick<Filtros, "regiao" | "uf" | "municipio">;

/**
 * O mapa so se aproxima quando um local e escolhido. Remover um filtro de local (limpar, ou voltar
 * uma lista para "Todos") mantem a posicao em que a pessoa esta.
 */
export function deveEnquadrar(anterior: Local, novo: Local): boolean {
  return (["regiao", "uf", "municipio"] as const).some((c) => novo[c] !== "" && novo[c] !== anterior[c]);
}

export function atendeGeografia(m: Municipio, f: Filtros): boolean {
  if (f.regiao && m.regiao !== f.regiao) return false;
  if (f.uf && m.uf !== f.uf) return false;
  if (f.municipio && m.codigo !== f.municipio) return false;
  if (f.topN > 0 && (f.topEscopo === "uf" ? m.rankUf : m.rank) > f.topN) return false;
  return true;
}

export function atendeTecnologia(mask: number, geracoes: number, modo: ModoTecnologia): boolean {
  if (geracoes === 0) return true;
  if (modo === "somente") return mask === geracoes;
  if (modo === "sem") return (mask & geracoes) === 0;
  return (mask & geracoes) === geracoes;
}

export function descreverTecnologia(geracoes: number, modo: ModoTecnologia): string {
  const nomes = GERACOES.filter((g) => geracoes & g.bit).map((g) => g.nome);
  if (nomes.length === 0) return "Todas as ERBs, com qualquer tecnologia.";
  const lista = nomes.length > 1 ? `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}` : nomes[0];
  if (modo === "somente") return `ERBs com ${lista} e nenhuma outra tecnologia.`;
  if (modo === "sem") return `ERBs sem ${nomes.join(" nem ")}.`;
  return `ERBs que têm ${lista}, com ou sem outras.`;
}

export interface Contagem {
  recorte: number; // atende geografia, operadora e tecnologia
  base: number; // atende geografia e operadora
  populacao: number;
}

export interface Resultado {
  indices: number[]; // pontos com ao menos uma ERB no recorte
  pontos: number; // indices.length
  total: number; // ERBs no recorte
  base: number;
  locais: number;
  com5g: number;
  municipiosNoFiltro: number;
  municipiosComSite: number;
  porOperadora: number[]; // ERBs, por geografia e tecnologia, ignorando o filtro de operadora
  porMunicipio: Map<string, Contagem>; // somente municipios dentro do filtro
  porUf: Map<string, Contagem>;
}

export function agregar(
  sites: Sites,
  municipios: Municipio[],
  totalOperadoras: number,
  f: Filtros,
): Resultado {
  const porMunicipio = new Map<string, Contagem>();
  const porUf = new Map<string, Contagem>();
  const contagemDe: (Contagem | null)[] = municipios.map((m) => {
    if (!atendeGeografia(m, f)) return null;
    const contagem = { recorte: 0, base: 0, populacao: m.populacao };
    porMunicipio.set(m.codigo, contagem);
    let uf = porUf.get(m.uf);
    if (!uf) porUf.set(m.uf, (uf = { recorte: 0, base: 0, populacao: 0 }));
    uf.populacao += m.populacao;
    return contagem;
  });

  const operadoras = new Set(f.operadoras);
  const porOperadora = new Array<number>(totalOperadoras).fill(0);
  const locais = new Set<number>();
  const indices: number[] = [];
  let base = 0;
  let total = 0;
  let com5g = 0;
  let ultimo = -1;

  // cada ERB e filtrada pelas proprias tecnologias; o ponto entra se alguma ERB dele passar
  for (let e = 0; e < sites.erbMask.length; e++) {
    const i = sites.erbSite[e];
    const contagem = contagemDe[sites.mun[i]];
    if (!contagem) continue;
    const tecnologias = sites.erbMask[e];
    const tecnologia = atendeTecnologia(tecnologias, f.geracoes, f.modo);
    if (tecnologia) porOperadora[sites.op[i]]++;
    if (operadoras.size > 0 && !operadoras.has(sites.op[i])) continue;
    const uf = porUf.get(municipios[sites.mun[i]].uf)!;
    contagem.base++;
    uf.base++;
    base++;
    if (!tecnologia) continue;
    contagem.recorte++;
    uf.recorte++;
    total++;
    if (i !== ultimo) {
      ultimo = i;
      indices.push(i);
      locais.add(sites.local[i]);
    }
    if (tecnologias & 8) com5g++;
  }

  let municipiosComSite = 0;
  for (const c of porMunicipio.values()) if (c.recorte > 0) municipiosComSite++;

  return {
    indices,
    pontos: indices.length,
    total,
    base,
    locais: locais.size,
    com5g,
    municipiosNoFiltro: porMunicipio.size,
    municipiosComSite,
    porOperadora,
    porMunicipio,
    porUf,
  };
}

export type MetricaDeSites = "sites" | "habitantes" | "participacao";
export type Metrica = MetricaDeSites | "cobertura" | "coberturaArea";

/** Valor usado para colorir uma area; null = sem site no recorte. */
export function valorDaMetrica(c: Contagem, metrica: MetricaDeSites): number | null {
  if (metrica === "participacao") return c.base > 0 ? c.recorte / c.base : null;
  if (c.recorte === 0) return null;
  return metrica === "habitantes" ? c.populacao / c.recorte : c.recorte;
}

/** Limites superiores das classes (quantis), sem repeticoes. */
export function limitesDeClasse(valores: number[], classes = 5): number[] {
  if (valores.length === 0) return [];
  const ordenados = [...valores].sort((a, b) => a - b);
  const limites: number[] = [];
  for (let k = 1; k <= classes; k++) {
    const posicao = Math.ceil((k * ordenados.length) / classes) - 1;
    const limite = ordenados[posicao];
    if (limite !== limites.at(-1)) limites.push(limite);
  }
  return limites;
}

export function classeDe(valor: number, limites: number[]): number {
  const i = limites.findIndex((limite) => valor <= limite);
  return i === -1 ? limites.length - 1 : i;
}

/** Texto de cada classe da legenda. Contagens inteiras nao repetem o limite anterior. */
export function rotulosDasClasses(
  limites: number[],
  formatar: (v: number) => string,
  inteiros: boolean,
): string[] {
  return limites.map((limite, i) => {
    if (i === 0) return `até ${formatar(limite)}`;
    if (!inteiros) return `acima de ${formatar(limites[i - 1])} até ${formatar(limite)}`;
    const inicio = limites[i - 1] + 1;
    return inicio === limite ? formatar(limite) : `${formatar(inicio)} a ${formatar(limite)}`;
  });
}
