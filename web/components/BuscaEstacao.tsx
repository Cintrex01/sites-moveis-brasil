"use client";

import { useState, type FormEvent } from "react";
import { normalizarEstacao } from "../lib/busca.ts";

export default function BuscaEstacao({ aoBuscar }: {
  aoBuscar: (numero: string) => Promise<boolean>; // false = numero nao encontrado
}) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const numero = normalizarEstacao(texto);
    if (!numero) return setAviso("Digite o número da estação.");
    setAviso("");
    setBuscando(true);
    try {
      if (!(await aoBuscar(numero))) setAviso(`Estação ${numero} não encontrada nesta base.`);
    } catch (erro) {
      setAviso(`Não foi possível buscar: ${(erro as Error).message}`);
    } finally {
      setBuscando(false);
    }
  };

  return (
    <fieldset>
      <legend>Buscar estação</legend>
      <form className="busca" onSubmit={enviar}>
        <input type="search" inputMode="numeric" aria-label="Número da estação" placeholder="Número da estação"
          value={texto} onChange={(e) => { setTexto(e.target.value); setAviso(""); }} />
        <button type="submit" disabled={buscando}>{buscando ? "Buscando…" : "Buscar"}</button>
      </form>
      <p className="ajuda" role="status">{aviso || "Número da Anatel. A busca limpa os filtros."}</p>
    </fieldset>
  );
}
