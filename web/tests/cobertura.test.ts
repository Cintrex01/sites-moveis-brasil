import assert from "node:assert/strict";
import { test } from "node:test";
import { analisarLacunas, type ConsultaCobertura } from "../lib/analise.ts";
import {
  colunasDe,
  fracaoAgregada,
  fracaoDoMunicipio,
  tabelaDeCobertura,
  type Cobertura,
} from "../lib/cobertura.ts";
import { FILTROS_INICIAIS, type Municipio, type Sites } from "../lib/filtro.ts";
import { comUmaErb } from "./util.ts";

// operadoras: A, B e a uniao; tres municipios, o ultimo sem dado
const porOperadora = [[2000, 8000, null], [5000, 4000, null], [6000, 9000, null]];
const cobertura: Cobertura = {
  periodo: "09-2026",
  operadoras: ["A", "B", "Todas"],
  tecnologias: ["Todas", "2G", "3G", "4G", "5G"],
  moradores: [1000, 3000, null],
  areaKm2: [30, 10, null],
  pessoas: Array(5).fill(porOperadora),
  area: Array(5).fill(porOperadora),
};

test("sem marcacao usa a uniao; operadora sem dado fica de fora", () => {
  assert.deepEqual(colunasDe(cobertura, []), [2]);
  assert.deepEqual(colunasDe(cobertura, ["B", "SEM DADO"]), [1]);
  assert.equal(fracaoDoMunicipio(cobertura, "5G", "pessoas", colunasDe(cobertura, ["SEM DADO"]), 0), null);
});

test("varias operadoras usam a maior cobertura do municipio", () => {
  assert.equal(fracaoDoMunicipio(cobertura, "5G", "pessoas", [0, 1], 0), 0.5);
  assert.equal(fracaoDoMunicipio(cobertura, "5G", "pessoas", [0, 1], 1), 0.8);
});

test("media ponderada por moradores ou area, ignorando sem dado", () => {
  assert.equal(fracaoAgregada(cobertura, "5G", "pessoas", [2], [0, 1, 2]), 0.825);
  assert.equal(fracaoAgregada(cobertura, "5G", "area", [2], [0, 1, 2]), 0.675);
  assert.equal(fracaoAgregada(cobertura, "5G", "pessoas", [2], [2]), null);
});

test("tabela traz a uniao primeiro e marca quem nao tem dado", () => {
  const tabela = tabelaDeCobertura(cobertura, ["A", "C"], "pessoas", [0, 1]);
  assert.deepEqual(tabela.map((l) => [l.nome, l.valores[4]]), [["Todas", 0.825], ["A", 0.65], ["C", null]]);
});

test("lacunas por moradores sem sinal", () => {
  const municipios: Municipio[] = [0, 1, 2].map((i) => (
    { codigo: `350000${i}`, nome: `C${i}`, uf: "SP", regiao: "Sudeste", populacao: 100 * (i + 1), rank: i + 1, rankUf: i + 1 }
  ));
  const semSites: Sites = comUmaErb({ lat: [], lon: [], op: [], mask: [], mun: [], local: [] });
  const consultar: ConsultaCobertura = (sinal, m) => {
    const fracao = fracaoDoMunicipio(cobertura, sinal, "pessoas", [2], m);
    return fracao === null ? null : { fracao, moradores: cobertura.moradores[m]! };
  };
  const r = analisarLacunas(semSites, municipios, FILTROS_INICIAIS, "semSinal5g", consultar);
  assert.deepEqual(r.linhas.map((l) => [l.municipio, l.semSinal]), [[0, 400], [1, 300]]);
  assert.equal(r.semSinal, 700);
  const semSite = analisarLacunas(semSites, municipios, FILTROS_INICIAIS, "sem5g", consultar);
  assert.equal(semSite.linhas.length, 3);
  assert.equal(semSite.comAlgumSinal, 2);
});
