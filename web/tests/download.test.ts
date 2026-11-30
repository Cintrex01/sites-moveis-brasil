import assert from "node:assert/strict";
import { test } from "node:test";
import {
  blocosDosSites, fracaoDoAndamento, tamanhoLegivel, textoDoAndamento,
} from "../lib/download.ts";

test("pede cada bloco de detalhes uma vez", () => {
  assert.deepEqual(blocosDosSites([0, 1, 499, 500, 1200, 3], 500), [0, 1, 2]);
  assert.deepEqual(blocosDosSites([], 500), []);
});

test("a barra so avanca, das partes ate o arquivo pronto", () => {
  const passos = [
    fracaoDoAndamento({ fase: "baixando", feitos: 0, total: 224 }),
    fracaoDoAndamento({ fase: "baixando", feitos: 112, total: 224 }),
    fracaoDoAndamento({ fase: "baixando", feitos: 224, total: 224 }),
    fracaoDoAndamento({ fase: "montando" }),
    fracaoDoAndamento({ fase: "pronto", nome: "sites.csv", bytes: 1, linhas: 1, unidade: "sites" }),
  ];
  assert.deepEqual(passos, [...passos].sort((a, b) => a - b));
  assert.deepEqual([passos[0], passos.at(-1)], [0, 1]);
});

test("avisa o que foi entregue", () => {
  assert.equal(tamanhoLegivel(22_500_000), "22,5 MB");
  assert.equal(tamanhoLegivel(1_400), "1 KB");
  const { titulo, detalhe } = textoDoAndamento(
    { fase: "pronto", nome: "sites.csv", bytes: 22_500_000, linhas: 111_508, unidade: "sites" });
  assert.equal(titulo, "Download iniciado");
  assert.match(detalhe, /sites\.csv · 111\.508 sites · 22,5 MB/);
});
