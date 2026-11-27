// CSV no formato que o Excel em portugues abre direto: ";" e virgula decimal.

export type Celula = string | number | null;

function formatar(valor: Celula): string {
  if (valor === null) return "";
  if (typeof valor === "number") return String(valor).replace(".", ",");
  // texto iniciado por = + - @ seria interpretado como formula pela planilha
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

export function gerarCsv(cabecalho: string[], linhas: Celula[][]): string {
  const BOM = "﻿";
  return BOM + [cabecalho, ...linhas].map((l) => l.map(formatar).join(";")).join("\r\n") + "\r\n";
}
