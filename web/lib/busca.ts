// Busca um site pelo numero de estacao da Anatel.
import type { Sites } from "./filtro.ts";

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
