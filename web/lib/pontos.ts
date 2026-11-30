// Expressoes do MapLibre que aplicam os filtros aos pontos vindos dos blocos (PMTiles).
import { atendeTecnologia, type Filtros } from "./filtro.ts";

export type Expressao = unknown[];

/** Mascaras de tecnologia (0 a 15) que passam no filtro. */
function mascarasAceitas(f: Filtros): number[] {
  return Array.from({ length: 16 }, (_, m) => m).filter((m) => atendeTecnologia(m, f.geracoes, f.modo));
}

/** Mesmo criterio de agregar(): local, operadora e tecnologia. */
export function filtroDosPontos(f: Filtros): Expressao {
  const condicoes: Expressao[] = [];
  const igual = (campo: string, valor: string) => condicoes.push(["==", ["get", campo], valor]);
  if (f.regiao) igual("regiao", f.regiao);
  if (f.uf) igual("uf", f.uf);
  if (f.municipio) igual("mun", f.municipio);
  if (f.topN > 0) condicoes.push(["<=", ["get", f.topEscopo === "uf" ? "rankUf" : "rank"], f.topN]);
  if (f.operadoras.length) condicoes.push(["in", ["get", "op"], ["literal", f.operadoras]]);
  if (f.geracoes) condicoes.push(["in", ["get", "mask"], ["literal", mascarasAceitas(f)]]);
  return ["all", ...condicoes];
}

/**
 * Sites no mesmo local viram aneis concentricos: cada um cresce conforme quantos sites visiveis
 * ficam por dentro dele. A propriedade b<operadora> guarda a tecnologia de cada um desses.
 */
export function escalaDosPontos(f: Filtros, totalOperadoras: number): Expressao {
  const operadoras = f.operadoras.length
    ? f.operadoras : Array.from({ length: totalOperadoras }, (_, i) => i);
  const aceitas = mascarasAceitas(f);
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
