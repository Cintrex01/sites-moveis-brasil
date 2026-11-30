"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  CHAVE_DO_TEMA, CONSULTA_ESCURO, lerPreferencia, resolverTema,
  type Preferencia, type Tema,
} from "../lib/tema.ts";
import { PALETAS, type Paleta } from "../lib/visual.ts";

interface Contexto {
  tema: Tema;
  paleta: Paleta;
  preferencia: Preferencia;
  escolher: (p: Preferencia) => void;
}

const ContextoDoTema = createContext<Contexto | null>(null);

// o navegador pode negar o armazenamento (modo privado); a escolha entao vale so nesta visita
function preferenciaGuardada(): Preferencia {
  try {
    return lerPreferencia(window.localStorage.getItem(CHAVE_DO_TEMA));
  } catch {
    return "auto";
  }
}

/** Montar somente no navegador: le a preferencia guardada logo no inicio. */
export function ProvedorDoTema({ children }: { children: ReactNode }) {
  const [preferencia, setPreferencia] = useState(preferenciaGuardada);
  const [aparelhoEscuro, setAparelhoEscuro] = useState(() => window.matchMedia(CONSULTA_ESCURO).matches);

  useEffect(() => {
    const consulta = window.matchMedia(CONSULTA_ESCURO);
    const acompanhar = () => setAparelhoEscuro(consulta.matches);
    consulta.addEventListener("change", acompanhar);
    return () => consulta.removeEventListener("change", acompanhar);
  }, []);

  const tema = resolverTema(preferencia, aparelhoEscuro);
  useEffect(() => {
    document.documentElement.dataset.tema = tema;
  }, [tema]);

  const escolher = (p: Preferencia) => {
    setPreferencia(p);
    try {
      window.localStorage.setItem(CHAVE_DO_TEMA, p);
    } catch {
      // sem armazenamento, segue sem guardar
    }
  };

  return (
    <ContextoDoTema value={{ tema, paleta: PALETAS[tema], preferencia, escolher }}>
      {children}
    </ContextoDoTema>
  );
}

export function useTema(): Contexto {
  const contexto = useContext(ContextoDoTema);
  if (!contexto) throw new Error("useTema precisa estar dentro de ProvedorDoTema");
  return contexto;
}
