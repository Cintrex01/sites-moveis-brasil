// Monta os CSVs de cada visao e entrega o arquivo ao navegador.
import {
  LACUNAS, SINAL_DA_LACUNA, type Comparativo, type Lacunas, type TipoLacuna,
} from "./analise.ts";
import { SINAIS, tabelaDeCobertura, type Medida } from "./cobertura.ts";
import { gerarCsv, type Celula } from "./csv.ts";
import { carregarDetalhe, type Dados } from "./dados.ts";
import { blocosDosSites, type Andamento } from "./download.ts";
import { GERACOES } from "./filtro.ts";

const decimal = (v: number, casas = 4) => Number(v.toFixed(casas));

export async function csvDosSites(
  dados: Dados, indices: number[], aoAvancar: (a: Andamento) => void,
): Promise<string> {
  const { meta, sites, municipios } = dados;
  // primeiro baixa os blocos, contando cada um; depois as linhas saem do que ja esta guardado
  const blocos = blocosDosSites(indices, meta.blocoDetalhes);
  let feitos = 0;
  aoAvancar({ fase: "baixando", feitos, total: blocos.length });
  await Promise.all(blocos.map(async (bloco) => {
    await carregarDetalhe(meta, bloco * meta.blocoDetalhes);
    aoAvancar({ fase: "baixando", feitos: ++feitos, total: blocos.length });
  }));
  aoAvancar({ fase: "montando" });
  // deixa a tela mostrar a fase antes do trabalho que a ocupa
  await new Promise((resolver) => setTimeout(resolver, 60));
  const linhas: Celula[][] = await Promise.all(indices.map(async (i) => {
    const m = municipios[sites.mun[i]];
    const d = await carregarDetalhe(meta, i);
    return [
      meta.operadoras[sites.op[i]], m.codigo, m.nome, m.uf, m.regiao, m.populacao, m.rank,
      sites.lat[i], sites.lon[i],
      GERACOES.filter((g) => sites.mask[i] & g.bit).map((g) => g.nome).join("+"),
      d.faixas.join(", "), d.tipos5g.join(", "), d.infra.join(", "), d.endereco,
      sites.n[i], d.estacoes.join(", "), d.primeiro, d.ultimo, d.coordDivergente ? "sim" : "não",
      d.foraMunicipio || null,
    ];
  }));
  return gerarCsv([
    "operadora", "codigo_ibge", "municipio", "uf", "regiao", "populacao", "ranking_populacao",
    "latitude", "longitude", "tecnologias", "tecnologia_frequencia_mhz", "tipo_5g", "infraestrutura",
    "endereco", "erbs", "estacoes", "primeiro_licenciamento", "ultimo_licenciamento", "coordenada_divergente",
    "metros_fora_do_municipio",
  ], linhas);
}

export function csvDoComparativo(dados: Dados, c: Comparativo, municipios: number[]): string {
  const nomes = c.operadoras.map((l) => dados.meta.operadoras[l.operadora]);
  // a primeira linha da tabela de cobertura e a uniao "Todas", que nao tem linha de sites
  const medidas: Medida[] = ["pessoas", "area"];
  const cobertura = medidas.map((m) => tabelaDeCobertura(dados.cobertura, nomes, m, municipios).slice(1));
  const sinais = Object.keys(SINAIS).map((s) => s.toLowerCase());
  return gerarCsv(
    ["operadora", "erbs_no_recorte", "participacao", "erbs_no_local",
      ...GERACOES.map((g) => `erbs_com_${g.nome.toLowerCase()}`),
      "municipios_com_erb", "municipios_com_5g", "municipios_no_filtro",
      ...sinais.map((s) => `cobertura_moradores_${s}`), ...sinais.map((s) => `cobertura_area_${s}`),
      "periodo_cobertura"],
    c.operadoras.map((l, i) => [
      dados.meta.operadoras[l.operadora], l.sites, decimal(l.participacao), l.base,
      ...l.porGeracao, l.municipios, l.municipios5g, c.municipiosNoFiltro,
      ...cobertura.flatMap((t) => t[i].valores.map((v) => (v === null ? null : decimal(v)))),
      dados.cobertura.periodo,
    ]),
  );
}

export function csvDasLacunas(dados: Dados, lacunas: Lacunas, tipo: TipoLacuna): string {
  return gerarCsv(
    ["lacuna", "codigo_ibge", "municipio", "uf", "regiao", "populacao", "ranking_populacao",
      "erbs", "erbs_5g", "operadoras", "habitantes_por_erb", "tecnologia_cobertura",
      "cobertura_moradores", "moradores_sem_sinal", "periodo_cobertura"],
    lacunas.linhas.map((l) => {
      const m = dados.municipios[l.municipio];
      return [
        LACUNAS[tipo], m.codigo, m.nome, m.uf, m.regiao, m.populacao, m.rank, l.sites, l.sites5g,
        l.operadoras.map((o) => dados.meta.operadoras[o]).join(", "),
        l.habitantesPorSite === null ? null : decimal(l.habitantesPorSite, 1),
        SINAIS[SINAL_DA_LACUNA[tipo]], l.cobertura === null ? null : decimal(l.cobertura),
        l.semSinal, dados.cobertura.periodo,
      ];
    }),
  );
}

/** Entrega o arquivo ao navegador e devolve o tamanho em bytes. */
export function baixar(nome: string, conteudo: string): number {
  const arquivo = new Blob([conteudo], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(arquivo);
  const link = document.createElement("a");
  link.href = url;
  link.download = nome;
  link.click();
  // arquivos grandes podem demorar a ser lidos pelo navegador
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return arquivo.size;
}
