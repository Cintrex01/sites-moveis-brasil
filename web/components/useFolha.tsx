"use client";

import { useRef, useState, type PointerEvent } from "react";
import { acaoDoGesto } from "../lib/folha.ts";

/**
 * Painel que sobe de baixo no celular. Devolve a classe do painel e a alca, que fica escondida
 * em telas largas.
 */
export function useFolha(aoFechar: () => void) {
  const [expandida, setExpandida] = useState(false);
  const inicio = useRef<number | null>(null);

  const aplicar = (deslocamento: number) => {
    const acao = acaoDoGesto(deslocamento, expandida);
    if (acao === "fechar") aoFechar();
    else setExpandida(acao === "alternar" ? !expandida : acao === "expandir");
  };

  const alca = (
    <button type="button" className="alca"
      aria-label={expandida ? "Diminuir o painel" : "Aumentar o painel"}
      onPointerDown={(e: PointerEvent<HTMLButtonElement>) => {
        inicio.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e) => {
        if (inicio.current === null) return;
        aplicar(e.clientY - inicio.current);
        inicio.current = null;
      }}
      onPointerCancel={() => { inicio.current = null; }}
      // pelo teclado o clique chega sem eventos de ponteiro
      onClick={(e) => { if (e.detail === 0) aplicar(0); }}>
      <span />
    </button>
  );

  return { classe: expandida ? "folha expandida" : "folha", alca };
}
