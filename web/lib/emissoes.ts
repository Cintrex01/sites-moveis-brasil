// Frequencias e larguras de banda de um site, resumidas para a tela.

export type Emissao = [
  geracao: string | null, txMhz: number | null, rxMhz: number | null, larguraMhz: number | null,
];

export interface LinhaDeEmissao {
  geracao: string;
  tx: string; // em MHz: um valor ou "menor a maior"
  rx: string;
  largura: string;
  quantidade: number; // frequencias reunidas na linha
}

/** Acima disso, as frequencias de mesma geracao e largura viram um intervalo (caso comum no 2G). */
export const MAXIMO_SEPARADAS = 3;

const numero = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4, useGrouping: false });

function intervalo(valores: (number | null)[]): string {
  const validos = valores.filter((v): v is number => v !== null);
  if (validos.length === 0) return "–";
  const menor = Math.min(...validos);
  const maior = Math.max(...validos);
  return menor === maior ? numero.format(menor) : `${numero.format(menor)} a ${numero.format(maior)}`;
}

function largura(mhz: number | null): string {
  if (mhz === null) return "–";
  return mhz < 1 ? `${numero.format(mhz * 1000)} kHz` : `${numero.format(mhz)} MHz`;
}

/** Ordena da geracao mais nova para a mais antiga e, dentro dela, pela frequencia de transmissao. */
export function resumirEmissoes(emissoes: Emissao[]): LinhaDeEmissao[] {
  const grupos = new Map<string, Emissao[]>();
  for (const e of emissoes) {
    const chave = `${e[0]}|${e[3]}`;
    const grupo = grupos.get(chave);
    if (grupo) grupo.push(e);
    else grupos.set(chave, [e]);
  }
  return [...grupos.values()]
    .flatMap((g) => (g.length > MAXIMO_SEPARADAS ? [g] : g.map((e) => [e])))
    .map((g) => ({
      ordem: Math.min(...g.map((e) => e[1] ?? Infinity)),
      geracao: g[0][0] ?? "–",
      tx: intervalo(g.map((e) => e[1])),
      rx: intervalo(g.map((e) => e[2])),
      largura: largura(g[0][3]),
      quantidade: g.length,
    }))
    // sem geracao fica por ultimo
    .sort((a, b) => (a.geracao === "–" ? 1 : 0) - (b.geracao === "–" ? 1 : 0)
      || b.geracao.localeCompare(a.geracao) || a.ordem - b.ordem)
    .map(({ ordem: _, ...linha }) => linha);
}

export interface Tecnologia {
  geracao: string; // "–" quando o arquivo nao informa
  faixas: number[]; // bandas em MHz, em ordem crescente
  maiorLargura: string; // "" quando nao informada
  linhas: LinhaDeEmissao[];
}

/**
 * Um bloco por geracao, da mais nova para a mais antiga. `geracoes` sao as do site e `faixas`
 * vem no formato "4G:700"; uma geracao sem frequencia informada tambem aparece.
 */
export function porTecnologia(geracoes: string[], faixas: string[], emissoes: Emissao[]): Tecnologia[] {
  const linhas = resumirEmissoes(emissoes);
  const nomes = [...new Set([...geracoes, ...linhas.map((l) => l.geracao)])]
    // sem geracao fica por ultimo
    .sort((a, b) => (a === "–" ? 1 : 0) - (b === "–" ? 1 : 0) || b.localeCompare(a));
  return nomes.map((geracao) => {
    const larguras = emissoes.filter((e) => (e[0] ?? "–") === geracao && e[3] !== null).map((e) => e[3]!);
    return {
      geracao,
      faixas: faixas.flatMap((f) => {
        const [g, mhz] = f.split(":");
        return g === geracao ? [Number(mhz)] : [];
      }).sort((a, b) => a - b),
      maiorLargura: larguras.length ? largura(Math.max(...larguras)) : "",
      linhas: linhas.filter((l) => l.geracao === geracao),
    };
  });
}
