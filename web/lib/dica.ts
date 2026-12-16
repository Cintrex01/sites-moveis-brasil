// Texto da dica ao passar o mouse sobre os pontos do mapa.
import type { Sites } from "./filtro.ts";

/**
 * Operadoras dos pontos, com o numero de ERBs de cada uma quando ha mais de uma ERB por operadora.
 * Com poucos pontos separados, so os nomes ("VIVO · TIM"); com muitos, "VIVO ×120 · TIM ×30".
 * A ordem segue o indice da operadora (da maior para a menor).
 */
export function resumoDasOperadoras(sites: Sites, pontos: number[], operadoras: string[]): string {
  const erbs = new Map<number, number>();
  for (const i of pontos) erbs.set(sites.op[i], (erbs.get(sites.op[i]) ?? 0) + sites.n[i]);
  const linhas = [...erbs].sort((a, b) => a[0] - b[0]);
  const simples = linhas.every(([, n]) => n === 1);
  const lista = linhas.map(([op, n]) => (simples ? operadoras[op] : `${operadoras[op]}\u00a0×${n}`)).join(" · ");
  const total = linhas.reduce((s, [, n]) => s + n, 0);
  return total > 1 && linhas.length > 0 && !simples ? `${total} ERBs · ${lista}` : lista;
}
