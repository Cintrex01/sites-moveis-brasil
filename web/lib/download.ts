// Andamento de uma exportacao, do pedido ate a entrega do arquivo ao navegador.

export type Andamento =
  | { fase: "baixando"; feitos: number; total: number } // partes dos detalhes
  | { fase: "montando" }
  | { fase: "pronto"; nome: string; bytes: number; linhas: number; unidade: string }
  | { fase: "erro"; mensagem: string };

/** Indices dos blocos de detalhes necessarios para os sites pedidos. */
export const blocosDosSites = (indices: number[], tamanho: number): number[] =>
  [...new Set(indices.map((i) => Math.floor(i / tamanho)))];

/** Fracao da barra: as partes ocupam 90%; montar o arquivo completa o restante. */
export function fracaoDoAndamento(a: Andamento): number {
  if (a.fase === "baixando") return a.total ? (0.9 * a.feitos) / a.total : 0;
  return a.fase === "montando" ? 0.95 : 1;
}

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function tamanhoLegivel(bytes: number): string {
  if (bytes >= 1_000_000) return `${numero.format(bytes / 1_000_000)} MB`;
  return `${numero.format(Math.max(1, Math.round(bytes / 1000)))} KB`;
}

export function textoDoAndamento(a: Andamento): { titulo: string; detalhe: string } {
  switch (a.fase) {
    case "baixando":
      return {
        titulo: "Preparando o CSV…",
        detalhe: `${Math.round(fracaoDoAndamento(a) * 100)}% · ${a.feitos} de ${a.total} partes recebidas`,
      };
    case "montando":
      return { titulo: "Montando o arquivo…", detalhe: "Quase pronto." };
    case "pronto":
      return {
        titulo: "Download iniciado",
        detalhe: `${a.nome} · ${a.linhas.toLocaleString("pt-BR")} ${a.unidade} · ${tamanhoLegivel(a.bytes)}. ` +
          "Confira a pasta de downloads.",
      };
    case "erro":
      return { titulo: "Não foi possível exportar", detalhe: a.mensagem };
  }
}
