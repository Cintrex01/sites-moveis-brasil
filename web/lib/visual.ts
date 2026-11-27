// Cores validadas para daltonismo (modo claro): roxo, laranja e azul; demais em cinza.
const CORES_OPERADORA: Record<string, string> = {
  VIVO: "#b0359c",
  CLARO: "#eb6834",
  TIM: "#2a78d6",
};
export const COR_OUTRAS = "#6f6d67";
export const corDaOperadora = (nome: string) => CORES_OPERADORA[nome] ?? COR_OUTRAS;

// rampa sequencial de um so tom, do claro (menor) para o escuro (maior)
export const RAMPA = ["#86b6ef", "#5598e7", "#2a78d6", "#1c5cab", "#104281"];
export const COR_SEM_SITE = "#d8d6ce";

/** Espalha n classes pela rampa, mantendo os extremos. */
export const coresDasClasses = (n: number) =>
  Array.from({ length: n }, (_, i) => RAMPA[n === 1 ? 2 : Math.round((i * (RAMPA.length - 1)) / (n - 1))]);

const inteiro = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const percentual = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export const formatarInteiro = (v: number) => inteiro.format(v);
export const formatarPercentual = (v: number) => percentual.format(v);
