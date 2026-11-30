// Gesto da alca dos paineis que sobem de baixo, no celular.

export type AcaoDaFolha = "expandir" | "recolher" | "fechar" | "alternar";

/** Deslocamento minimo, em pixels, para o movimento contar como arrasto. */
export const ARRASTO_MINIMO = 40;

/**
 * `deslocamento` e quanto o dedo andou na vertical (negativo = para cima). Um toque alterna o
 * tamanho; arrastar para cima expande; para baixo recolhe e, ja recolhida, fecha.
 */
export function acaoDoGesto(deslocamento: number, expandida: boolean): AcaoDaFolha {
  if (deslocamento <= -ARRASTO_MINIMO) return "expandir";
  if (deslocamento >= ARRASTO_MINIMO) return expandida ? "recolher" : "fechar";
  return "alternar";
}
