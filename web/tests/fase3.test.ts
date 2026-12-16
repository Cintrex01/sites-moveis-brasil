import { estacaoDoEndereco, linkDoSite } from "../lib/endereco.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { analisarLacunas, comparar } from "../lib/analise.ts";
import { gerarCsv } from "../lib/csv.ts";
import { ESTADO_INICIAL, deQuery, paraQuery, type Estado } from "../lib/endereco.ts";
import { FILTROS_INICIAIS, type Municipio, type Sites } from "../lib/filtro.ts";
import { comUmaErb } from "./util.ts";

const cidade = (codigo: string, uf: string, populacao: number, rank: number): Municipio =>
  ({ codigo, nome: `Cidade ${codigo}`, uf, regiao: uf === "SP" ? "Sudeste" : "Nordeste", populacao, rank, rankUf: rank });

// 0: duas operadoras e 5G; 1: so a operadora 1, sem 5G; 2: sem site
const municipios = [cidade("3500001", "SP", 1000, 1), cidade("2900001", "BA", 600, 2), cidade("2900002", "BA", 200, 3)];
const sites: Sites = comUmaErb({
  lat: [0, 0, 0, 0],
  lon: [0, 0, 0, 0],
  op: [0, 1, 1, 1],
  mask: [12, 4, 4, 2],
  mun: [0, 0, 1, 1],
  local: [0, 1, 2, 3],
});
const filtros = (mudancas: Partial<typeof FILTROS_INICIAIS> = {}) => ({ ...FILTROS_INICIAIS, ...mudancas });

test("comparativo: participacao segue a tecnologia, composicao nao", () => {
  const c = comparar(sites, municipios, 2, filtros({ geracoes: 8, operadoras: [1] }));
  assert.deepEqual(c.operadoras.map((l) => [l.operadora, l.sites, l.participacao, l.base]),
    [[0, 1, 1, 1], [1, 0, 0, 3]]);
  assert.deepEqual(c.operadoras[1].porGeracao, [0, 1, 2, 0]);
  assert.deepEqual(c.ufs, [{ uf: "SP", total: 1, porOperadora: [1, 0] }]);
  assert.equal(c.municipiosNoFiltro, 3);
});

test("comparativo respeita o filtro de local", () => {
  const c = comparar(sites, municipios, 2, filtros({ uf: "BA" }));
  assert.deepEqual(c.operadoras.map((l) => [l.operadora, l.sites, l.municipios]), [[1, 2, 1]]);
});

test("lacunas por tecnologia e presenca", () => {
  const ids = (tipo: Parameters<typeof analisarLacunas>[3], f = filtros()) =>
    analisarLacunas(sites, municipios, f, tipo).linhas.map((l) => l.municipio);
  assert.deepEqual(ids("sem5g"), [1, 2]);
  assert.deepEqual(ids("sem4g"), [2]);
  assert.deepEqual(ids("semSite"), [2]);
  assert.deepEqual(ids("umaOperadora"), [1]);
  assert.deepEqual(ids("habitantes"), [0, 1]);
  assert.equal(analisarLacunas(sites, municipios, filtros(), "sem5g").populacao, 800);
});

test("lacunas com operadora marcada", () => {
  const f = (op: number) => filtros({ operadoras: [op] });
  // a operadora 1 nao tem 5G em lugar nenhum
  assert.equal(analisarLacunas(sites, municipios, f(1), "sem5g").linhas.length, 3);
  // o municipio 0 tem duas operadoras, entao nao e "uma so" mesmo filtrando
  assert.equal(analisarLacunas(sites, municipios, f(0), "umaOperadora").linhas.length, 0);
  assert.equal(analisarLacunas(sites, municipios, f(1), "umaOperadora").linhas.length, 1);
});

test("lacunas ignoram o filtro de tecnologia", () => {
  assert.equal(analisarLacunas(sites, municipios, filtros({ geracoes: 8 }), "semSite").linhas.length, 1);
});

test("csv escapa separadores, aspas e formulas", () => {
  assert.equal(
    gerarCsv(["a", "b", "c", "d"], [['x;"y"', -23.5, "=1+1", null]]),
    '﻿a;b;c;d\r\n"x;""y""";-23,5;\'=1+1;\r\n',
  );
});

const operadoras = ["VIVO", "GIGA+"];

test("url: ida e volta preserva o estado", () => {
  const estado: Estado = {
    filtros: filtros({ operadoras: [1, 0], regiao: "Nordeste", uf: "BA", municipio: "2900001",
      topN: 2, topEscopo: "uf", geracoes: 12, modo: "somente" }),
    aba: "lacunas",
    metrica: "participacao",
    nivel: "municipio",
    lacuna: "umaOperadora",
    sinal: "4G",
  };
  assert.deepEqual(deQuery(paraQuery(estado, operadoras), operadoras, municipios), estado);
});

test("url: padrao fica vazio e valores invalidos sao ignorados", () => {
  assert.equal(paraQuery(ESTADO_INICIAL, operadoras), "");
  assert.deepEqual(
    deQuery("op=NADA,&uf=XX&mun=1&top=-3&tec=99&modo=x&aba=y&cor=z&lacuna=w", operadoras, municipios),
    ESTADO_INICIAL,
  );
});

test("link de um site leva so o numero da estacao", () => {
  const link = linkDoSite("https://exemplo.test/", "1014473184");
  assert.equal(link, "https://exemplo.test/?estacao=1014473184");
  assert.equal(estacaoDoEndereco(new URL(link).search), "1014473184");
  assert.equal(estacaoDoEndereco("?estacao=abc"), "");
  assert.equal(estacaoDoEndereco(""), "");
});
