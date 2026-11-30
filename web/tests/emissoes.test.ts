import assert from "node:assert/strict";
import { test } from "node:test";
import { porTecnologia, resumirEmissoes, type Emissao } from "../lib/emissoes.ts";

test("lista as frequencias da geracao mais nova para a mais antiga", () => {
  const linhas = resumirEmissoes([
    ["4G", 1830, 1735, 10], ["5G", 3550, 3550, 100], ["4G", 788, 733, 10], [null, 900, null, null],
  ]);
  assert.deepEqual(linhas.map((l) => [l.geracao, l.tx, l.rx, l.largura]), [
    ["5G", "3550", "3550", "100 MHz"],
    ["4G", "788", "733", "10 MHz"],
    ["4G", "1830", "1735", "10 MHz"],
    ["–", "900", "–", "–"],
  ]);
});

test("resume muitas frequencias de mesma largura em um intervalo", () => {
  const gsm: Emissao[] = [945.2, 945.4, 946, 959.8].map((tx) => ["2G", tx, tx - 45, 0.2]);
  assert.deepEqual(resumirEmissoes(gsm), [
    { geracao: "2G", tx: "945,2 a 959,8", rx: "900,2 a 914,8", largura: "200 kHz", quantidade: 4 },
  ]);
});

test("ate tres frequencias ficam separadas", () => {
  const linhas = resumirEmissoes([["3G", 2112.5, 1922.5, 5], ["3G", 2117.5, 1927.5, 5]]);
  assert.deepEqual(linhas.map((l) => [l.tx, l.quantidade]), [["2112,5", 1], ["2117,5", 1]]);
});

test("agrupa por tecnologia, com bandas e maior largura", () => {
  const blocos = porTecnologia(["3G", "4G"], ["4G:1800", "4G:700", "3G:850"], [
    ["4G", 788, 733, 10], ["4G", 1842.5, 1747.5, 15], [null, 900, null, null],
  ]);
  assert.deepEqual(blocos.map((b) => [b.geracao, b.faixas, b.maiorLargura, b.linhas.length]), [
    ["4G", [700, 1800], "15 MHz", 2],
    ["3G", [850], "", 0],
    ["–", [], "", 1],
  ]);
});
