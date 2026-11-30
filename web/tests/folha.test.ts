import assert from "node:assert/strict";
import { test } from "node:test";
import { acaoDoGesto } from "../lib/folha.ts";

test("toque curto alterna o tamanho do painel", () => {
  assert.equal(acaoDoGesto(0, false), "alternar");
  assert.equal(acaoDoGesto(-39, true), "alternar");
});

test("arrastar para cima expande", () => {
  assert.equal(acaoDoGesto(-80, false), "expandir");
});

test("arrastar para baixo recolhe e depois fecha", () => {
  assert.equal(acaoDoGesto(80, true), "recolher");
  assert.equal(acaoDoGesto(80, false), "fechar");
});
