import assert from "node:assert/strict";
import { test } from "node:test";
import { interpolar } from "../lib/animacao.ts";

test("comeca no valor antigo, avanca sem passar e termina exato no novo", () => {
  assert.equal(interpolar(100, 200, 0), 100);
  const meio = interpolar(100, 200, 0.5);
  assert.ok(meio > 150 && meio < 200 && Number.isInteger(meio), String(meio));
  assert.equal(interpolar(100, 200, 1), 200);
  assert.equal(interpolar(0.1, 0.7, 1.4), 0.7);
});

test("percentuais continuam fracionarios no caminho", () => {
  assert.ok(!Number.isInteger(interpolar(0.2, 0.8, 0.5)));
});
