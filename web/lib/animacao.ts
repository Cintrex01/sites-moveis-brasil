/** Valor intermediario entre `de` e `para`, desacelerando no fim; t vai de 0 a 1. */
export function interpolar(de: number, para: number, t: number): number {
  if (t >= 1) return para;
  const suave = 1 - (1 - t) ** 3;
  const valor = de + (para - de) * suave;
  // contagens continuam inteiras durante a animacao
  return Number.isInteger(de) && Number.isInteger(para) ? Math.round(valor) : valor;
}
