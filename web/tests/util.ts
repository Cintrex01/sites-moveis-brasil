import { prepararSites, type PontosDoArquivo, type Sites } from "../lib/filtro.ts";

type Base = Pick<PontosDoArquivo, "lat" | "lon" | "op" | "mask" | "mun" | "local">;

/** Pontos com uma ERB cada, com as tecnologias do proprio ponto. */
export function comUmaErb(base: Base): Sites {
  return comErbs(base, base.mask.map((m) => [m]));
}

/** `erbs[i]` traz a mascara de tecnologia de cada ERB do ponto i; `mask` vira a uniao delas. */
export function comErbs(base: Omit<Base, "mask">, erbs: number[][]): Sites {
  return prepararSites({
    ...base,
    mask: erbs.map((l) => l.reduce((a, b) => a | b, 0)),
    n: erbs.map((l) => l.length),
    ms: erbs.map((l) => [...new Set(l)].reduce((s, m) => s + (1 << m), 0)),
    erbMask: erbs.flat(),
  });
}
