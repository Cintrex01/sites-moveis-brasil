import assert from "node:assert/strict";
import { test } from "node:test";
import { resumoDasOperadoras } from "../lib/dica.ts";
import { comUmaErb, comErbs } from "./util.ts";

const nomes = ["VIVO", "TIM", "CLARO"];

test("poucos pontos mostram so os nomes das operadoras", () => {
  const sites = comUmaErb({ lat: [0, 0], lon: [0, 0], op: [0, 1], mask: [4, 4], mun: [0, 0], local: [0, 0] });
  assert.equal(resumoDasOperadoras(sites, [0, 1], nomes), "VIVO · TIM");
  assert.equal(resumoDasOperadoras(sites, [1], nomes), "TIM");
});

test("muitos pontos viram a quantidade de ERBs por operadora, em vez de repetir o nome", () => {
  const op = [0, 0, 0, 1, 1, 2];
  const sites = comUmaErb({
    lat: op.map(() => 0), lon: op.map(() => 0), op, mask: op.map(() => 4), mun: op.map(() => 0), local: op.map(() => 0),
  });
  assert.equal(resumoDasOperadoras(sites, [0, 1, 2, 3, 4, 5], nomes), "6 ERBs · VIVO\u00a0×3 · TIM\u00a0×2 · CLARO\u00a0×1");
});

test("conta as ERBs de cada ponto, nao os pontos", () => {
  const sites = comErbs({ lat: [0, 0], lon: [0, 0], op: [0, 1], mun: [0, 0], local: [0, 0] }, [[4, 4, 8], [4]]);
  assert.equal(resumoDasOperadoras(sites, [0, 1], nomes), "4 ERBs · VIVO\u00a0×3 · TIM\u00a0×1");
});
