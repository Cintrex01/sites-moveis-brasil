"use client";

import { useEffect, useState } from "react";

/** Mesmo limite usado em globals.css: abaixo disso vale o layout de celular. */
export const TELA_ESTREITA = "(max-width: 800px)";

/** Usar somente em componentes montados no navegador. */
export function useTelaEstreita(): boolean {
  const [estreita, setEstreita] = useState(() => window.matchMedia(TELA_ESTREITA).matches);
  useEffect(() => {
    const consulta = window.matchMedia(TELA_ESTREITA);
    const acompanhar = () => setEstreita(consulta.matches);
    consulta.addEventListener("change", acompanhar);
    return () => consulta.removeEventListener("change", acompanhar);
  }, []);
  return estreita;
}
