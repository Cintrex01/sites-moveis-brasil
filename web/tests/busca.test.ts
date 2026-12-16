import assert from "node:assert/strict";
import { test } from "node:test";
import { interpretarBusca, indiceDeEstacoes, normalizarEstacao, pontosProximos } from "../lib/busca.ts";
import type { Sites } from "../lib/filtro.ts";
import { comUmaErb } from "./util.ts";

test("numero aceita espacos, pontos e texto ao redor", () => {
  assert.equal(normalizarEstacao(" 1.003.227.080 "), "1003227080");
  assert.equal(normalizarEstacao("estacao 697459152"), "697459152");
  assert.equal(normalizarEstacao("abc"), "");
});

test("cada estacao aponta para o seu site, mesmo com varias no site", () => {
  const indice = indiceDeEstacoes([["10"], ["20", "30"]]);
  assert.deepEqual([indice.get("10"), indice.get("30"), indice.get("40")], [0, 1, undefined]);
});

test("o site encontrado vem antes dos vizinhos do mesmo local", () => {
  const sites: Sites = comUmaErb({
    lat: [0, 0, 1], lon: [0, 0, 1], op: [0, 1, 0], mask: [4, 4, 4], mun: [0, 0, 0], local: [7, 7, 8],
  });
  assert.deepEqual(pontosProximos(sites, 1), [1, 0]);
  assert.deepEqual(pontosProximos(sites, 2), [2]);
});

const cidades = [
  ["3550308", "São Paulo", "SP"], ["2610707", "Paulista", "PE"], ["2509909", "Paulista", "PB"],
  ["3143906", "Muriaé", "MG"],
].map(([codigo, nome, uf]) => ({ codigo, nome, uf, regiao: "", populacao: 1, rank: 1, rankUf: 1 }));

test("numeros sao estacao e texto e municipio", () => {
  assert.deepEqual(interpretarBusca(" 1.014.473.184 ", cidades), { tipo: "estacao", numero: "1014473184" });
  assert.deepEqual(interpretarBusca("muriae", cidades), { tipo: "municipio", codigo: "3143906" });
  assert.deepEqual(interpretarBusca("Paulista (PB)", cidades), { tipo: "municipio", codigo: "2509909" });
  assert.deepEqual(interpretarBusca("sao p", cidades), { tipo: "municipio", codigo: "3550308" });
});

test("busca vazia, ambigua ou desconhecida explica o motivo", () => {
  const motivo = (t: string) => {
    const r = interpretarBusca(t, cidades);
    return r.tipo === "invalida" ? r.motivo : "";
  };
  assert.match(motivo("  "), /Digite/);
  assert.match(motivo("paulista"), /mais de um/);
  assert.match(motivo("Atlântida"), /não encontrado/);
});

test("pontos a poucos metros mostram juntos as suas ERBs, de qualquer operadora", () => {
  // Porto Seguro: os dois primeiros ficam a cerca de 1 m (0,00001 grau de longitude), o terceiro a 30 m,
  // o quarto do outro lado de uma fronteira de celula da grade
  const lat = -16.47508;
  const sites: Sites = comUmaErb({
    lat: [lat, lat, lat, -16.47508, -16.47508],
    lon: [-39.06689, -39.0669, -39.06662, -39.06689, -39.06683],
    op: [1, 1, 1, 2, 1],
    mask: [4, 4, 4, 4, 4], mun: [0, 0, 0, 0, 0], local: [0, 1, 2, 0, 4],
  });
  // 0 e 3 estao na mesma coordenada; 1 a ~1 m; 4 a ~6 m; 2 a ~30 m
  assert.deepEqual(pontosProximos(sites, 1), [1, 0, 3, 4]);
  assert.deepEqual(pontosProximos(sites, 0), [0, 1, 3, 4]);
  assert.deepEqual(pontosProximos(sites, 2), [2]);
});
