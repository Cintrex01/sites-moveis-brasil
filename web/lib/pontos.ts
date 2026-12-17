// Expressoes do MapLibre que aplicam os filtros aos pontos vindos dos blocos (PMTiles).
import { atendeErb, type Filtros } from "./filtro.ts";

export type Expressao = unknown[];

/** Mascaras de ERB (0 a 31: tecnologias e Ran Sharing) que passam no filtro. */
function mascarasAceitas(f: Filtros): number[] {
  return Array.from({ length: 32 }, (_, m) => m).filter((m) => atendeErb(m, f));
}

/**
 * Valores de "ms" (combinacoes de tecnologia e Ran Sharing das ERBs de um ponto) com ao menos uma ERB que passa no
 * filtro. O MapLibre nao tem operacoes de bits, entao a lista sai pronta daqui.
 */
export function conjuntosAceitos(f: Filtros, conjuntos: number[]): number[] {
  const aceitas = mascarasAceitas(f);
  return conjuntos.filter((c) => aceitas.some((m) => c & (1 << m)));
}

/** "ms" de um setor (uma so ERB): um bit por mascara possivel. Serve ao filtro das cunhas de direcao. */
export const TODAS_AS_MASCARAS: number[] = Array.from({ length: 32 }, (_, m) => 2 ** m);

/** Mesmo criterio de agregar(): local, operadora e tecnologia de cada ERB. */
export function filtroDosPontos(f: Filtros, conjuntos: number[]): Expressao {
  const condicoes: Expressao[] = [];
  const igual = (campo: string, valor: string) => condicoes.push(["==", ["get", campo], valor]);
  if (f.regiao) igual("regiao", f.regiao);
  if (f.uf) igual("uf", f.uf);
  if (f.municipio) igual("mun", f.municipio);
  if (f.topN > 0) condicoes.push(["<=", ["get", f.topEscopo === "uf" ? "rankUf" : "rank"], f.topN]);
  if (f.operadoras.length) condicoes.push(["in", ["get", "op"], ["literal", f.operadoras]]);
  if (f.geracoes || f.ranSharing) condicoes.push(["in", ["get", "ms"], ["literal", conjuntosAceitos(f, conjuntos)]]);
  return ["all", ...condicoes];
}

/**
 * Pontos no mesmo local viram aneis concentricos: cada um cresce conforme quantos pontos visiveis
 * ficam por dentro dele. A propriedade b<operadora> guarda o "ms" de cada um desses.
 */
export function escalaDosPontos(f: Filtros, totalOperadoras: number, conjuntos: number[]): Expressao {
  const operadoras = f.operadoras.length
    ? f.operadoras : Array.from({ length: totalOperadoras }, (_, i) => i);
  const aceitas = conjuntosAceitos(f, conjuntos);
  const porDentro = operadoras.map(
    (op) => ["case", ["in", ["get", `b${op}`], ["literal", aceitas]], 1, 0]);
  return ["+", 1, ["*", 0.8, ["+", 0, ...porDentro]]];
}

/** Grupos em que os pontos de mesmo anel sao alternados na ordem de desenho. */
export const GRUPOS_DE_ORDEM = 8;

/**
 * Aneis maiores por baixo; entre vizinhos a ordem alterna, sem favorecer operadora. Sao poucos
 * valores de proposito: o MapLibre faz um desenho separado para cada valor, e um valor por
 * ponto trava a pagina.
 */
export function ordemDosPontos(escala: Expressao): Expressao {
  return ["+", ["-", 0, escala], ["*", 0.01, ["%", ["get", "i"], GRUPOS_DE_ORDEM]]];
}
