// Busca por numero de estacao da Anatel ou por municipio.
import type { Municipio, Sites } from "./filtro.ts";

export const rotuloDoMunicipio = (m: Municipio): string => `${m.nome} (${m.uf})`;

// sem acentos e sem diferenca entre maiusculas e minusculas
const simplificar = (texto: string) =>
  texto.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

export type Pedido =
  | { tipo: "estacao"; numero: string }
  | { tipo: "municipio"; codigo: string }
  | { tipo: "invalida"; motivo: string };

/** So numeros (com espacos, pontos ou tracos) e estacao; texto e nome de municipio. */
export function interpretarBusca(texto: string, municipios: Municipio[]): Pedido {
  const alvo = simplificar(texto);
  if (!alvo) return { tipo: "invalida", motivo: "Digite o número da ERB (estação) ou o município." };
  if (/^[\d\s.-]+$/.test(alvo)) {
    const numero = normalizarEstacao(alvo);
    if (numero) return { tipo: "estacao", numero };
  }
  const exatos = municipios.filter(
    (m) => simplificar(rotuloDoMunicipio(m)) === alvo || simplificar(m.nome) === alvo);
  const achados = exatos.length ? exatos
    : municipios.filter((m) => simplificar(m.nome).startsWith(alvo));
  if (achados.length === 1) return { tipo: "municipio", codigo: achados[0].codigo };
  return {
    tipo: "invalida",
    motivo: achados.length ? "Há mais de um município assim: escolha um na lista." : "Município não encontrado.",
  };
}

/** Fica so com os digitos, para aceitar numeros colados com espacos ou pontos. */
export const normalizarEstacao = (texto: string): string => texto.replace(/\D/g, "");

/** `listas` traz as estacoes de cada site, na mesma ordem de sites.json. */
export function indiceDeEstacoes(listas: string[][]): Map<string, number> {
  return new Map(listas.flatMap((estacoes, site) => estacoes.map((e) => [e, site] as const)));
}

/** Pontos a ate esta distancia (em metros) mostram juntos as suas ERBs. A grade abaixo so serve ate cerca de 11 m. */
const METROS_DO_AGRUPAMENTO = 10;

// celula da grade de busca, em graus: 0,00012 sao cerca de 13 m de latitude e, na latitude do Brasil, mais de
// 11 m de longitude; a vizinhanca de 3 x 3 celulas cobre os 10 m
const CELULA = 0.00012;
const METROS_POR_GRAU = 110_574;

const grades = new WeakMap<Sites, Map<string, number[]>>();

function grade(sites: Sites): Map<string, number[]> {
  let g = grades.get(sites);
  if (!g) {
    g = new Map();
    sites.lat.forEach((lat, i) => {
      const chave = `${Math.floor(lat / CELULA)},${Math.floor(sites.lon[i] / CELULA)}`;
      const celula = g!.get(chave);
      if (celula) celula.push(i);
      else g!.set(chave, [i]);
    });
    grades.set(sites, g);
  }
  return g;
}

/**
 * O ponto dado seguido dos que ficam a ate `METROS_DO_AGRUPAMENTO` dele, de qualquer operadora. Nao
 * depende do zoom: ERBs da mesma torre costumam ter coordenadas que diferem em alguns metros.
 */
export function pontosProximos(sites: Sites, ponto: number): number[] {
  const g = grade(sites);
  const lat = sites.lat[ponto];
  const lon = sites.lon[ponto];
  const linha = Math.floor(lat / CELULA);
  const coluna = Math.floor(lon / CELULA);
  const metrosPorGrauDeLon = METROS_POR_GRAU * Math.cos((lat * Math.PI) / 180);
  const vizinhos: number[] = [];
  for (let dl = -1; dl <= 1; dl++) {
    for (let dc = -1; dc <= 1; dc++) {
      for (const i of g.get(`${linha + dl},${coluna + dc}`) ?? []) {
        if (i === ponto) continue;
        const y = (sites.lat[i] - lat) * METROS_POR_GRAU;
        const x = (sites.lon[i] - lon) * metrosPorGrauDeLon;
        if (x * x + y * y <= METROS_DO_AGRUPAMENTO ** 2) vizinhos.push(i);
      }
    }
  }
  return [ponto, ...vizinhos.sort((a, b) => a - b)];
}
