// Cobertura estimada pela Anatel (logica pura).

export const SINAIS = { Todas: "Qualquer", "2G": "2G", "3G": "3G", "4G": "4G", "5G": "5G" } as const;
export type Sinal = keyof typeof SINAIS;
export type Medida = "pessoas" | "area";

export interface Cobertura {
  periodo: string; // "MM-AAAA"
  operadoras: string[]; // inclui "Todas", a uniao das operadoras
  tecnologias: string[];
  moradores: (number | null)[]; // por municipio (indice em municipios), base do Censo
  areaKm2: (number | null)[];
  pessoas: (number | null)[][][]; // [tecnologia][operadora][municipio], de 0 a 10000
  area: (number | null)[][][];
}

/**
 * Colunas a consultar: sem operadora marcada, a uniao de todas; senao, as marcadas que tem dado.
 */
export function colunasDe(c: Cobertura, marcadas: string[]): number[] {
  const nomes = marcadas.length ? marcadas : ["Todas"];
  return nomes.map((n) => c.operadoras.indexOf(n)).filter((i) => i >= 0);
}

/**
 * Fracao coberta de um municipio. Com varias operadoras vale a maior: a uniao real nao pode ser
 * calculada e e pelo menos esse valor.
 */
export function fracaoDoMunicipio(
  c: Cobertura,
  sinal: Sinal,
  medida: Medida,
  colunas: number[],
  municipio: number,
): number | null {
  const t = c.tecnologias.indexOf(sinal);
  let maior: number | null = null;
  for (const o of colunas) {
    const v = c[medida][t]?.[o][municipio];
    if (v !== null && v !== undefined && (maior === null || v > maior)) maior = v;
  }
  return maior === null ? null : maior / 10_000;
}

/** Media dos municipios ponderada por moradores ou por area, ignorando os sem dado. */
export function fracaoAgregada(
  c: Cobertura,
  sinal: Sinal,
  medida: Medida,
  colunas: number[],
  municipios: Iterable<number>,
): number | null {
  const pesos = medida === "pessoas" ? c.moradores : c.areaKm2;
  let coberto = 0;
  let total = 0;
  for (const m of municipios) {
    const fracao = fracaoDoMunicipio(c, sinal, medida, colunas, m);
    const peso = pesos[m];
    if (fracao === null || !peso) continue;
    coberto += fracao * peso;
    total += peso;
  }
  return total ? coberto / total : null;
}

export interface LinhaCobertura {
  nome: string;
  valores: (number | null)[]; // na ordem de SINAIS
}

export function tabelaDeCobertura(
  c: Cobertura,
  operadoras: string[],
  medida: Medida,
  municipios: number[],
): LinhaCobertura[] {
  return ["Todas", ...operadoras].map((nome) => {
    const coluna = c.operadoras.indexOf(nome);
    return {
      nome,
      valores: (Object.keys(SINAIS) as Sinal[]).map((s) =>
        coluna < 0 ? null : fracaoAgregada(c, s, medida, [coluna], municipios)),
    };
  });
}
