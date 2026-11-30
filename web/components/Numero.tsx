"use client";

// Numero que desliza ate o valor novo quando os filtros mudam.
import { useEffect, useRef, useState } from "react";
import { interpolar } from "../lib/animacao.ts";

const DURACAO_MS = 450;

export default function Numero({ valor, formatar }: { valor: number; formatar: (v: number) => string }) {
  const [mostrado, setMostrado] = useState(valor);
  const atual = useRef(valor);

  useEffect(() => {
    const de = atual.current;
    // sem animacao para quem pede menos movimento
    if (de === valor || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      atual.current = valor;
      setMostrado(valor);
      return;
    }
    let quadro = 0;
    const inicio = performance.now();
    const passo = (agora: number) => {
      const t = Math.min(1, Math.max(0, (agora - inicio) / DURACAO_MS));
      atual.current = interpolar(de, valor, t);
      setMostrado(atual.current);
      if (t < 1) quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    // com a aba em segundo plano nao ha quadros: garante o valor final
    const garantia = setTimeout(() => {
      atual.current = valor;
      setMostrado(valor);
    }, DURACAO_MS + 100);
    return () => {
      cancelAnimationFrame(quadro);
      clearTimeout(garantia);
    };
  }, [valor]);

  return <>{formatar(mostrado)}</>;
}
