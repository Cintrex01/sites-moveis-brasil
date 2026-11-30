"use client";

import { useEffect, useState } from "react";
import { carregarMalhaMunicipios, type Malha } from "../lib/dados.ts";

/** Contornos dos municipios, baixados so quando alguma visao precisa deles. */
export function useMalhaMunicipios(precisa: boolean): { malha: Malha | null; erro: string } {
  const [malha, setMalha] = useState<Malha | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    if (!precisa || malha) return;
    let ativo = true;
    setErro("");
    carregarMalhaMunicipios()
      .then((m) => ativo && setMalha(m))
      .catch((e: Error) => ativo && setErro(e.message));
    return () => { ativo = false; };
  }, [precisa, malha]);
  return { malha, erro: precisa ? erro : "" };
}
