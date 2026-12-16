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

/** O site encontrado seguido dos demais que dividem o mesmo local. */
export function sitesDoLocal(sites: Sites, site: number): number[] {
  const local = sites.local[site];
  return [site, ...sites.local.flatMap((l, i) => (l === local && i !== site ? [i] : []))];
}
