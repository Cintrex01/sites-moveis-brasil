"use client";

import { useLayoutEffect, useRef } from "react";

/**
 * Prepara as tabelas de um bloco para virarem cartoes no celular: cada celula ganha o titulo da
 * coluna (mostrado pelo CSS). Os papeis sao declarados porque mudar o "display" de uma tabela
 * faz alguns leitores de tela deixarem de reconhece-la. Tabelas de duas colunas ficam como estao.
 */
export function useTabelasEmpilhaveis<T extends HTMLElement>() {
  const bloco = useRef<T>(null);
  useLayoutEffect(() => {
    bloco.current?.querySelectorAll("table").forEach((tabela) => {
      const titulos = [...tabela.querySelectorAll("thead th")].map((th) => th.textContent ?? "");
      if (titulos.length < 3) return;
      tabela.classList.add("empilhavel");
      const papel = (seletor: string, nome: string) =>
        tabela.querySelectorAll(seletor).forEach((e) => e.setAttribute("role", nome));
      tabela.setAttribute("role", "table");
      papel("thead, tbody", "rowgroup");
      papel("tr", "row");
      papel("th", "columnheader");
      papel("tbody td", "cell");
      tabela.querySelectorAll("tbody tr").forEach((linha) => {
        [...linha.children].forEach((celula, i) => celula.setAttribute("data-rotulo", titulos[i] ?? ""));
      });
    });
  });
  return bloco;
}
