import assert from "node:assert/strict";
import { test } from "node:test";
import { participacaoPorArea } from "../lib/analise.ts";
import { FILTROS_INICIAIS, type Municipio, type Sites } from "../lib/filtro.ts";
import { comUmaErb } from "./util.ts";
import { linkGoogleMaps, centro, escalasDosPontos, projetar, raioProporcional } from "../lib/geo.ts";

const quadrado = (x: number, y: number, lado: number) =>
  [[x, y], [x + lado, y], [x + lado, y + lado], [x, y + lado], [x, y]];

test("centro usa o maior poligono", () => {
  assert.deepEqual(centro({ type: "Polygon", coordinates: [quadrado(-50, -10, 2)] }), [-49, -9]);
  assert.deepEqual(
    centro({ type: "MultiPolygon", coordinates: [[quadrado(0, 0, 1)], [quadrado(10, 10, 4)]] }),
    [12, 12]);
});

test("area do circulo e proporcional ao valor, com raio minimo", () => {
  assert.equal(raioProporcional(100, 100, 20), 20);
  assert.equal(raioProporcional(25, 100, 20), 10);
  assert.equal(raioProporcional(1, 100_000, 20), 2);
  assert.equal(raioProporcional(0, 100, 20), 0);
});

// os dois primeiros sites dividem o local 7
const sites: Sites = comUmaErb({
  lat: [0, 0, 1], lon: [0, 0, 1], op: [1, 0, 1], mask: [4, 8, 4], mun: [0, 0, 1], local: [7, 7, 8],
});

test("sites no mesmo local viram aneis, com a primeira operadora por fora", () => {
  const escalas = escalasDosPontos(sites, [0, 1, 2]);
  assert.deepEqual([escalas.get(1), escalas.get(0), escalas.get(2)], [1.8, 1, 1]);
  assert.equal(escalasDosPontos(sites, [0]).get(0), 1);
});

test("participacao por estado e municipio ignora o filtro de operadora", () => {
  const municipios: Municipio[] = [
    { codigo: "3500001", nome: "A", uf: "SP", regiao: "Sudeste", populacao: 1, rank: 1, rankUf: 1 },
    { codigo: "3500002", nome: "B", uf: "SP", regiao: "Sudeste", populacao: 1, rank: 2, rankUf: 2 },
  ];
  const f = { ...FILTROS_INICIAIS, operadoras: [0] };
  assert.deepEqual([...participacaoPorArea(sites, municipios, 2, f, false)],
    [["35", { total: 3, porOperadora: [1, 2] }]]);
  const detalhe = participacaoPorArea(sites, municipios, 2, { ...f, geracoes: 4 }, true);
  assert.deepEqual(detalhe.get("3500001"), { total: 1, porOperadora: [0, 1] });
});

test("projecao encaixa o desenho na largura", () => {
  const g = { type: "Polygon" as const, coordinates: [quadrado(0, -0.5, 1)] };
  const d = projetar([g], 100);
  assert.equal(d.altura, 100);
  assert.ok(d.caminho(g).startsWith("M0.0,100.0L100.0,100.0"));
});

test("link do Google Maps leva a coordenada do site", () => {
  assert.equal(linkGoogleMaps(-21.14503, -42.3641),
    "https://www.google.com/maps/search/?api=1&query=-21.14503%2C-42.3641");
});
