import assert from "node:assert/strict";
import { test } from "node:test";
import { SCRIPT_DO_TEMA, lerPreferencia, resolverTema } from "../lib/tema.ts";
import { PALETAS, coresDasClasses, corDaOperadora } from "../lib/visual.ts";

test("sem escolha, o tema segue o aparelho", () => {
  assert.equal(resolverTema(lerPreferencia(null), true), "escuro");
  assert.equal(resolverTema(lerPreferencia("outro"), false), "claro");
});

test("a escolha vale mais que o aparelho", () => {
  assert.equal(resolverTema("claro", true), "claro");
  assert.equal(resolverTema("escuro", false), "escuro");
});

test("o script do cabecalho aplica a mesma regra, mesmo sem armazenamento", () => {
  const rodar = (guardado: string | null | Error, aparelhoEscuro: boolean) => {
    let aplicado = "";
    const armazenamento = {
      getItem: () => {
        if (guardado instanceof Error) throw guardado;
        return guardado;
      },
    };
    const documento = { documentElement: { setAttribute: (_: string, v: string) => { aplicado = v; } } };
    new Function("localStorage", "matchMedia", "document", SCRIPT_DO_TEMA)(
      armazenamento, () => ({ matches: aparelhoEscuro }), documento);
    return aplicado;
  };
  for (const guardado of [null, "auto", "claro", "escuro"]) {
    for (const aparelho of [true, false]) {
      assert.equal(rodar(guardado, aparelho), resolverTema(lerPreferencia(guardado), aparelho));
    }
  }
  assert.equal(rodar(new Error("negado"), true), "escuro");
});

test("cada tema tem suas cores de operadora e classes", () => {
  assert.notEqual(corDaOperadora("TIM", PALETAS.claro), corDaOperadora("TIM", PALETAS.escuro));
  assert.equal(corDaOperadora("ALGAR", PALETAS.escuro), PALETAS.escuro.outras);
  for (const paleta of Object.values(PALETAS)) {
    assert.deepEqual(coresDasClasses(5, paleta), paleta.rampa);
    assert.deepEqual(coresDasClasses(2, paleta), [paleta.rampa[0], paleta.rampa[4]]);
  }
});
