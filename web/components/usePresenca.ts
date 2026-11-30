"use client";

import { useEffect, useState } from "react";

/** Duracao das animacoes de saida; igual a --transicao em globals.css. */
export const TRANSICAO_MS = 240;

/**
 * Mantem um elemento na tela enquanto ele anima a saida. Quando `valor` vira null, continua
 * devolvendo o ultimo valor, com `saindo` verdadeiro, ate o fim da animacao.
 */
export function usePresenca<T>(valor: T | null, duracao = TRANSICAO_MS): { valor: T | null; saindo: boolean } {
  const [retido, setRetido] = useState(valor);
  if (valor !== null && valor !== retido) setRetido(() => valor);
  useEffect(() => {
    if (valor !== null) return;
    const espera = setTimeout(() => setRetido(null), duracao);
    return () => clearTimeout(espera);
  }, [valor, duracao]);
  return { valor: valor ?? retido, saindo: valor === null && retido !== null };
}
