"use client";

import { Fragment, useEffect, useState } from "react";
import { carregarDetalhe, type Dados, type Detalhe } from "../lib/dados.ts";
import { GERACOES } from "../lib/filtro.ts";
import { corDaOperadora, formatarInteiro } from "../lib/visual.ts";

const MAXIMO = 8;

const data = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "não informado");

function faixasPorGeracao(faixas: string[]): string {
  const grupos = new Map<string, number[]>();
  for (const item of faixas) {
    const [geracao, faixa] = item.split(":");
    grupos.set(geracao, [...(grupos.get(geracao) ?? []), Number(faixa)]);
  }
  return [...grupos]
    .map(([g, f]) => `${g}: ${f.sort((a, b) => a - b).join(", ")} MHz`)
    .join(" · ");
}

export default function DetalheSites({ dados, indices, destaque, aoFechar }: {
  dados: Dados;
  indices: number[];
  destaque?: string; // numero de estacao buscado
  aoFechar: () => void;
}) {
  const [detalhes, setDetalhes] = useState<Map<number, Detalhe>>(new Map());
  const [erro, setErro] = useState("");
  const visiveis = indices.slice(0, MAXIMO);

  useEffect(() => {
    let ativo = true;
    setErro("");
    Promise.all(indices.slice(0, MAXIMO).map(async (i) => {
      const uf = dados.municipios[dados.sites.mun[i]].uf;
      return [i, await carregarDetalhe(dados.meta, uf, i)] as const;
    }))
      .then((pares) => ativo && setDetalhes(new Map(pares)))
      .catch((e: Error) => ativo && setErro(e.message));
    return () => { ativo = false; };
  }, [dados, indices]);

  return (
    <section className="detalhe" aria-label="Detalhes dos sites">
      <header>
        <h2>{indices.length === 1 ? "1 site neste ponto" : `${indices.length} sites neste ponto`}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar detalhes">×</button>
      </header>
      {erro && <p className="aviso" role="alert">Não foi possível carregar os detalhes: {erro}</p>}
      {visiveis.map((i) => {
        const operadora = dados.meta.operadoras[dados.sites.op[i]];
        const municipio = dados.municipios[dados.sites.mun[i]];
        const d = detalhes.get(i);
        return (
          <article key={i}>
            <h3><span className="marca" style={{ background: corDaOperadora(operadora) }} />{operadora}</h3>
            <p>{GERACOES.filter((g) => dados.sites.mask[i] & g.bit).map((g) => g.nome).join(" + ") || "Tecnologia não informada"}</p>
            <p>{municipio.nome} ({municipio.uf})</p>
            {d && (
              <dl>
                <dt>Endereço</dt><dd>{d.endereco || "não informado"}</dd>
                <dt>Frequências</dt><dd>{faixasPorGeracao(d.faixas) || "não informado"}</dd>
                {d.tipos5g.length > 0 && <><dt>Tipo de 5G</dt><dd>{d.tipos5g.join(", ")}</dd></>}
                <dt>Infraestrutura</dt><dd>{d.infra.join(", ") || "não informado"}</dd>
                <dt>Estações</dt>
                <dd>
                  {d.estacoes.map((e, posicao) => (
                    <Fragment key={e}>
                      {posicao > 0 && ", "}
                      {e === destaque ? <mark>{e}</mark> : e}
                    </Fragment>
                  ))}
                </dd>
                <dt>Primeiro licenciamento</dt><dd>{data(d.primeiro)}</dd>
                <dt>Último licenciamento</dt><dd>{data(d.ultimo)}</dd>
                <dt>Coordenada</dt>
                <dd>
                  {dados.sites.lat[i]}, {dados.sites.lon[i]}
                  {d.coordDivergente && " (há registros com coordenadas diferentes)"}
                </dd>
                {d.foraMunicipio > 0 && (
                  <><dt>Atenção</dt><dd>A coordenada fica a cerca de {formatarInteiro(d.foraMunicipio)} m
                    fora do município declarado.</dd></>
                )}
              </dl>
            )}
          </article>
        );
      })}
      {indices.length > MAXIMO && <p>Mostrando {MAXIMO}. Aproxime o mapa para separar os demais.</p>}
    </section>
  );
}
