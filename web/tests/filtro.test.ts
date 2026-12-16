import assert from "node:assert/strict";
import { test } from "node:test";
import { deveEnquadrar,
  FILTROS_INICIAIS,
  agregar,
  atendeTecnologia,
  classeDe,
  limitesDeClasse,
  rotulosDasClasses,
  valorDaMetrica,
  type Municipio,
  type Sites,
} from "../lib/filtro.ts";
import { comErbs, comUmaErb } from "./util.ts";

const municipios: Municipio[] = [
  { codigo: "3550308", nome: "São Paulo", uf: "SP", regiao: "Sudeste", populacao: 1000, rank: 1, rankUf: 1 },
  { codigo: "3509502", nome: "Campinas", uf: "SP", regiao: "Sudeste", populacao: 500, rank: 3, rankUf: 2 },
  { codigo: "2927408", nome: "Salvador", uf: "BA", regiao: "Nordeste", populacao: 800, rank: 2, rankUf: 1 },
];

// operadoras 0 e 1; os dois primeiros sites dividem o mesmo local
const sites: Sites = comUmaErb({
  lat: [0, 0, 1, 2],
  lon: [0, 0, 1, 2],
  op: [0, 1, 0, 1],
  mask: [4, 12, 8, 6],
  mun: [0, 0, 1, 2],
  local: [0, 0, 1, 2],
});

const rodar = (mudancas: Partial<typeof FILTROS_INICIAIS> = {}) =>
  agregar(sites, municipios, 2, { ...FILTROS_INICIAIS, ...mudancas });

test("modos de tecnologia", () => {
  const contar = (geracoes: number, modo: "contem" | "somente" | "sem") =>
    sites.mask.filter((m) => atendeTecnologia(m, geracoes, modo)).length;
  assert.equal(contar(4, "contem"), 3);
  assert.equal(contar(4, "somente"), 1);
  assert.equal(contar(12, "somente"), 1);
  assert.equal(contar(12, "contem"), 1);
  assert.equal(contar(8, "sem"), 2);
  assert.equal(contar(0, "somente"), 4);
});

test("sem filtros conta as ERBs", () => {
  const r = rodar();
  assert.equal(r.total, 4);
  assert.equal(r.com5g, 2);
  assert.deepEqual(r.porOperadora, [2, 2]);
});

test("filtro de operadora nao zera a contagem das demais", () => {
  const r = rodar({ operadoras: [0] });
  assert.equal(r.total, 2);
  assert.deepEqual(r.porOperadora, [2, 2]);
});

test("Top N nacional e por UF", () => {
  assert.equal(rodar({ topN: 2 }).total, 3);
  assert.equal(rodar({ topN: 1, topEscopo: "uf" }).total, 3);
  assert.equal(rodar({ topN: 1 }).municipiosNoFiltro, 1);
});

test("base ignora tecnologia e alimenta a participacao", () => {
  const sp = rodar({ uf: "SP", geracoes: 8 }).porUf.get("SP")!;
  assert.deepEqual(sp, { recorte: 2, base: 3, populacao: 1500 });
  assert.equal(valorDaMetrica(sp, "participacao"), 2 / 3);
  assert.equal(valorDaMetrica(sp, "habitantes"), 750);
});

test("area sem site no recorte", () => {
  const salvador = rodar({ geracoes: 8 }).porMunicipio.get("2927408")!;
  assert.equal(valorDaMetrica(salvador, "sites"), null);
  assert.equal(valorDaMetrica(salvador, "participacao"), 0);
});

test("classes por quantil", () => {
  const limites = limitesDeClasse([1, 1, 1, 1, 2, 3, 4, 5, 6, 100]);
  assert.deepEqual(limites, [1, 3, 5, 100]);
  assert.equal(classeDe(1, limites), 0);
  assert.equal(classeDe(4, limites), 2);
  assert.equal(classeDe(100, limites), 3);
});

test("rotulos da legenda", () => {
  assert.deepEqual(rotulosDasClasses([3, 4, 9], String, true), ["até 3", "4", "5 a 9"]);
  assert.deepEqual(rotulosDasClasses([0.5, 1], String, false), ["até 0.5", "acima de 0.5 até 1"]);
});

test("o mapa se aproxima ao escolher um local, e nao ao remover", () => {
  const nada = { regiao: "", uf: "", municipio: "" };
  const mg = { ...nada, uf: "MG" };
  const muriae = { ...mg, municipio: "3143906" };
  assert.ok(deveEnquadrar(nada, mg));
  assert.ok(deveEnquadrar(mg, muriae));
  assert.ok(deveEnquadrar(muriae, { ...nada, uf: "SP" }));
  assert.ok(deveEnquadrar(mg, { ...nada, regiao: "Sul" }));
  assert.ok(!deveEnquadrar(muriae, nada)); // limpar filtros
  assert.ok(!deveEnquadrar(muriae, mg)); // tirar so o municipio
  assert.ok(!deveEnquadrar({ ...mg, regiao: "Sudeste" }, { ...nada, regiao: "Sudeste" }));
  assert.ok(!deveEnquadrar(nada, nada));
});

test("a contagem e de ERBs, e a tecnologia vale para cada ERB", () => {
  // ponto 0: ERB 4G e ERB 5G; ponto 1: uma ERB 4G+5G
  const duas = comErbs(
    { lat: [0, 1], lon: [0, 1], op: [0, 0], mun: [0, 0], local: [0, 1] },
    [[4, 8], [12]],
  );
  const contar = (m: Partial<typeof FILTROS_INICIAIS>) =>
    agregar(duas, municipios, 1, { ...FILTROS_INICIAIS, ...m });
  const todas = contar({});
  assert.equal(todas.total, 3);
  assert.equal(todas.pontos, 2);
  assert.equal(todas.com5g, 2);
  // 4G e 5G ao mesmo tempo: so a ERB do ponto 1 (a uniao do ponto 0 teria as duas, mas nenhuma ERB tem)
  const ambas = contar({ geracoes: 12 });
  assert.equal(ambas.total, 1);
  assert.deepEqual(ambas.indices, [1]);
  // somente 4G: a ERB 4G do ponto 0
  const so4g = contar({ geracoes: 4, modo: "somente" });
  assert.equal(so4g.total, 1);
  assert.deepEqual(so4g.indices, [0]);
  assert.equal(contar({ geracoes: 8 }).total, 2);
});

test("RAN sharing vale para cada ERB e se combina com a tecnologia", () => {
  // ponto 0: duas ERBs, so a de 4G (4) e marcada (4 + 16); ponto 1: uma ERB 5G sem marca
  const dois: Sites = comErbs(
    { lat: [0, 1], lon: [0, 1], op: [0, 0], mun: [0, 1], local: [0, 1] },
    [[4 + 16, 8], [8]],
  );
  const contar = (m: Partial<typeof FILTROS_INICIAIS>) =>
    agregar(dois, municipios, 1, { ...FILTROS_INICIAIS, ...m });
  assert.equal(contar({}).total, 3);
  assert.equal(contar({ ranSharing: true }).total, 1);
  assert.equal(contar({ ranSharing: true }).pontos, 1);
  assert.equal(contar({ ranSharing: true, geracoes: 8 }).total, 0); // a ERB marcada nao tem 5G
  assert.equal(contar({ ranSharing: true, geracoes: 4, modo: "somente" }).total, 1); // o bit 16 nao conta como tecnologia
  assert.equal(contar({ ranSharing: true }).base, 3); // a base ignora o filtro de tecnologia e de RAN sharing
});
