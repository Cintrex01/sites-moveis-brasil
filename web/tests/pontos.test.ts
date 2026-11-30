import { createExpression } from "@maplibre/maplibre-gl-style-spec";
import assert from "node:assert/strict";
import { test } from "node:test";
import { FILTROS_INICIAIS, agregar, type Filtros, type Municipio, type Sites } from "../lib/filtro.ts";
import { escalasDosPontos } from "../lib/geo.ts";
import { escalaDosPontos, filtroDosPontos, type Expressao } from "../lib/pontos.ts";

const OPERADORAS = 4;
const municipios: Municipio[] = [
  { codigo: "3550308", nome: "São Paulo", uf: "SP", regiao: "Sudeste", populacao: 11, rank: 1, rankUf: 1 },
  { codigo: "3509502", nome: "Campinas", uf: "SP", regiao: "Sudeste", populacao: 5, rank: 3, rankUf: 2 },
  { codigo: "2927408", nome: "Salvador", uf: "BA", regiao: "Nordeste", populacao: 7, rank: 2, rankUf: 1 },
];

// todas as combinacoes de operadora e tecnologia, com locais compartilhados
const sites: Sites = { lat: [], lon: [], op: [], mask: [], mun: [], local: [] };
for (let local = 0; local < 60; local++) {
  for (let op = 0; op < OPERADORAS; op++) {
    if ((local + op) % 3 === 0) continue;
    sites.lat.push(0);
    sites.lon.push(0);
    sites.op.push(op);
    sites.mask.push((local * 7 + op * 5) % 16);
    sites.mun.push(local % municipios.length);
    sites.local.push(local);
  }
}

/** Propriedades do ponto como o pipeline grava nos blocos. */
function propriedades(i: number) {
  const m = municipios[sites.mun[i]];
  const abaixo = sites.op.flatMap((op, j) =>
    sites.local[j] === sites.local[i] && op > sites.op[i] ? [[`b${op}`, sites.mask[j]]] : []);
  return {
    i, op: sites.op[i], mask: sites.mask[i], mun: m.codigo, uf: m.uf, regiao: m.regiao,
    rank: m.rank, rankUf: m.rankUf, ...Object.fromEntries(abaixo),
  };
}

function avaliar(expressao: Expressao, tipo: "boolean" | "number", i: number): unknown {
  const compilada = createExpression(expressao, {
    type: tipo, "property-type": "data-driven", expression: { parameters: ["zoom", "feature"] },
  } as never);
  assert.equal(compilada.result, "success", JSON.stringify(compilada.value));
  return (compilada.value as unknown as { evaluate(g: object, f: object): unknown })
    .evaluate({ zoom: 10 }, { type: 1, properties: propriedades(i) });
}

const casos: Partial<Filtros>[] = [
  {},
  { operadoras: [1] },
  { operadoras: [0, 3] },
  { geracoes: 8 },
  { geracoes: 12, modo: "somente" },
  { geracoes: 4, modo: "sem", operadoras: [0, 2] },
  { regiao: "Sudeste" },
  { uf: "BA" },
  { municipio: "3509502" },
  { topN: 2 },
  { topN: 1, topEscopo: "uf", geracoes: 2 },
];

for (const caso of casos) {
  test(`blocos filtram e abrem aneis como o calculo em memoria: ${JSON.stringify(caso)}`, () => {
    const filtros = { ...FILTROS_INICIAIS, ...caso };
    const { indices } = agregar(sites, municipios, OPERADORAS, filtros);
    const todos = sites.op.map((_, i) => i);
    assert.deepEqual(todos.filter((i) => avaliar(filtroDosPontos(filtros), "boolean", i)), indices);
    const escalas = escalasDosPontos(sites, indices);
    const escala = escalaDosPontos(filtros, OPERADORAS);
    for (const i of indices) {
      assert.ok(Math.abs((avaliar(escala, "number", i) as number) - escalas.get(i)!) < 1e-9, `site ${i}`);
    }
  });
}
