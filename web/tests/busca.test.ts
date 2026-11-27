import assert from "node:assert/strict";
import { test } from "node:test";
import { indiceDeEstacoes, normalizarEstacao, sitesDoLocal } from "../lib/busca.ts";
import type { Sites } from "../lib/filtro.ts";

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
  const sites: Sites = {
    lat: [0, 0, 1], lon: [0, 0, 1], op: [0, 1, 0], mask: [4, 4, 4], mun: [0, 0, 0], local: [7, 7, 8],
  };
  assert.deepEqual(sitesDoLocal(sites, 1), [1, 0]);
  assert.deepEqual(sitesDoLocal(sites, 2), [2]);
});
