// Guarda os filtros e a visao atual na URL, para o link poder ser compartilhado.
import { LACUNAS, type TipoLacuna } from "./analise.ts";
import { SINAIS, type Sinal } from "./cobertura.ts";
import { FILTROS_INICIAIS, type Filtros, type Metrica, type Municipio } from "./filtro.ts";

export const ABAS = {
  mapa: "Mapa",
  comparativo: "Comparativo",
  lacunas: "Lacunas",
  sobre: "Sobre os dados",
} as const;
export type Aba = keyof typeof ABAS;
export type EscolhaNivel = "pontos" | "uf" | "municipio" | "operadoras";

export interface Estado {
  filtros: Filtros;
  aba: Aba;
  metrica: Metrica;
  nivel: EscolhaNivel;
  lacuna: TipoLacuna;
  sinal: Sinal; // tecnologia da cobertura mostrada no mapa
}

export const ESTADO_INICIAL: Estado = {
  filtros: FILTROS_INICIAIS,
  aba: "mapa",
  metrica: "sites",
  nivel: "pontos",
  lacuna: "sem5g",
  sinal: "5G",
};

/** Somente o que difere do padrao entra na URL. Operadoras vao pelo nome, que nao muda. */
export function paraQuery(estado: Estado, operadoras: string[]): string {
  const p = new URLSearchParams();
  const f = estado.filtros;
  const incluir = (chave: string, valor: string | number, padrao: string | number) => {
    if (valor !== padrao) p.set(chave, String(valor));
  };
  incluir("op", f.operadoras.map((i) => operadoras[i]).join(","), "");
  incluir("regiao", f.regiao, "");
  incluir("uf", f.uf, "");
  incluir("mun", f.municipio, "");
  incluir("top", f.topN, 0);
  incluir("escopo", f.topEscopo, "brasil");
  incluir("tec", f.geracoes, 0);
  incluir("modo", f.modo, "contem");
  incluir("ran", f.ranSharing ? 1 : 0, 0);
  incluir("aba", estado.aba, ESTADO_INICIAL.aba);
  incluir("cor", estado.metrica, ESTADO_INICIAL.metrica);
  incluir("nivel", estado.nivel, ESTADO_INICIAL.nivel);
  incluir("lacuna", estado.lacuna, ESTADO_INICIAL.lacuna);
  incluir("sinal", estado.sinal, ESTADO_INICIAL.sinal);
  return p.toString();
}

/** Parametros desconhecidos ou invalidos sao ignorados. */
export function deQuery(query: string, operadoras: string[], municipios: Municipio[]): Estado {
  const p = new URLSearchParams(query);
  const um = <T extends string>(chave: string, validos: readonly T[], padrao: T): T =>
    validos.find((v) => v === p.get(chave)) ?? padrao;
  const inteiro = (chave: string, maximo: number) => {
    const n = Number(p.get(chave));
    return Number.isInteger(n) && n > 0 && n <= maximo ? n : 0;
  };
  const texto = (chave: string, existe: (v: string) => boolean) => {
    const v = p.get(chave) ?? "";
    return v && existe(v) ? v : "";
  };

  return {
    filtros: {
      operadoras: [...new Set((p.get("op") ?? "").split(",").map((n) => operadoras.indexOf(n)))]
        .filter((i) => i >= 0),
      regiao: texto("regiao", (v) => municipios.some((m) => m.regiao === v)),
      uf: texto("uf", (v) => municipios.some((m) => m.uf === v)),
      municipio: texto("mun", (v) => municipios.some((m) => m.codigo === v)),
      topN: inteiro("top", municipios.length),
      topEscopo: um("escopo", ["brasil", "uf"], "brasil"),
      geracoes: inteiro("tec", 15),
      modo: um("modo", ["contem", "somente", "sem"], "contem"),
      ranSharing: p.get("ran") === "1",
    },
    aba: um("aba", Object.keys(ABAS) as Aba[], "mapa"),
    metrica: um("cor", ["sites", "habitantes", "participacao", "cobertura", "coberturaArea"], "sites"),
    nivel: um("nivel", ["pontos", "uf", "municipio", "operadoras"], "pontos"),
    lacuna: um("lacuna", Object.keys(LACUNAS) as TipoLacuna[], "sem5g"),
    sinal: um("sinal", Object.keys(SINAIS) as Sinal[], "5G"),
  };
}

/** Estacao pedida por um link de site (?estacao=123); "" quando nao ha. */
export function estacaoDoEndereco(query: string): string {
  const valor = new URLSearchParams(query).get("estacao") ?? "";
  return /^\d{1,12}$/.test(valor) ? valor : "";
}

/** Link que abre o painel direto em um site. */
export const linkDoSite = (base: string, estacao: string): string =>
  `${base}?estacao=${encodeURIComponent(estacao)}`;
