"use client";

import { useMemo, useState, type FormEvent } from "react";
import { interpretarBusca, rotuloDoMunicipio } from "../lib/busca.ts";
import type { Municipio } from "../lib/filtro.ts";
import Icone from "./Icone.tsx";

/** Campo unico: numero de estacao da Anatel ou nome de municipio. */
export default function Busca({ municipios, aoBuscarEstacao, aoEscolherMunicipio }: {
  municipios: Municipio[];
  aoBuscarEstacao: (numero: string) => Promise<boolean>; // false = numero nao encontrado
  aoEscolherMunicipio: (codigo: string) => void;
}) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState("");
  const [buscando, setBuscando] = useState(false);
  const nomes = useMemo(
    () => municipios.map(rotuloDoMunicipio).sort((a, b) => a.localeCompare(b, "pt-BR")), [municipios]);

  const buscar = async (valor: string) => {
    const pedido = interpretarBusca(valor, municipios);
    if (pedido.tipo === "invalida") return setAviso(pedido.motivo);
    setAviso("");
    if (pedido.tipo === "municipio") return aoEscolherMunicipio(pedido.codigo);
    setBuscando(true);
    try {
      if (!(await aoBuscarEstacao(pedido.numero))) {
        setAviso(`Estação ${pedido.numero} não encontrada nesta base.`);
      }
    } catch (erro) {
      setAviso(`Não foi possível buscar: ${(erro as Error).message}`);
    } finally {
      setBuscando(false);
    }
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void buscar(texto);
  };

  return (
    <div className="busca">
      <form onSubmit={enviar} role="search">
        <input type="search" id="busca-principal" list="busca-municipios" value={texto} placeholder="Estação ou município"
          aria-label="Número da estação ou nome do município"
          onChange={(e) => {
            const valor = e.target.value;
            setTexto(valor);
            setAviso("");
            // item escolhido na lista de sugestoes vai direto
            if (nomes.includes(valor)) void buscar(valor);
          }} />
        <button type="submit" disabled={buscando} aria-label="Buscar" title="Buscar">
          <Icone nome="busca" />
        </button>
        <datalist id="busca-municipios">
          {nomes.map((n) => <option key={n} value={n} />)}
        </datalist>
      </form>
      <p className="busca-aviso" role="status">{buscando ? "Buscando…" : aviso}</p>
    </div>
  );
}
