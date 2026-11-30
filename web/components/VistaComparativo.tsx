"use client";

import { useState } from "react";
import type { Comparativo } from "../lib/analise.ts";
import { SINAIS, tabelaDeCobertura, type Cobertura, type Medida } from "../lib/cobertura.ts";
import { GERACOES } from "../lib/filtro.ts";
import { corDaOperadora, formatarInteiro, formatarPercentual } from "../lib/visual.ts";
import { useTema } from "./Tema.tsx";
import { useTabelasEmpilhaveis } from "./useTabelasEmpilhaveis.ts";

const PRINCIPAIS = ["VIVO", "TIM", "CLARO"];

const parte = (valor: number, total: number) => (total ? formatarPercentual(valor / total) : "–");

const MEDIDAS: Record<Medida, string> = { pessoas: "Moradores", area: "Área" };

export default function VistaComparativo({
  operadoras, comparativo, marcadas, cobertura, municipiosNoLocal,
}: {
  cobertura: Cobertura;
  municipiosNoLocal: number[];
  operadoras: string[];
  comparativo: Comparativo;
  marcadas: number[];
}) {
  const { operadoras: linhas, ufs, municipiosNoFiltro } = comparativo;
  const [medida, setMedida] = useState<Medida>("pessoas");
  const { paleta } = useTema();
  const bloco = useTabelasEmpilhaveis<HTMLDivElement>();
  if (linhas.length === 0) return <p>Nenhum site nos locais filtrados.</p>;
  const maior = Math.max(...linhas.map((l) => l.participacao), 0.0001);
  const principais = PRINCIPAIS.map((n) => operadoras.indexOf(n)).filter((i) => i >= 0);
  const grupos = [
    ...principais.map((i) => ({ nome: operadoras[i], cor: corDaOperadora(operadoras[i], paleta) })),
    { nome: "Demais", cor: paleta.outras },
  ];
  const destaque = (i: number) => (marcadas.includes(i) ? "destacada" : undefined);
  const cobertos = tabelaDeCobertura(
    cobertura, linhas.map((l) => operadoras[l.operadora]), medida, municipiosNoLocal);

  return (
    <div ref={bloco}>
      <section>
        <h2>Participação por operadora</h2>
        <p className="ajuda">
          Segue os filtros de local e tecnologia. Todas as operadoras aparecem; as marcadas ficam realçadas.
        </p>
        <table>
          <thead>
            <tr>
              <th>Operadora</th><th className="celula-barra">Participação nos sites</th><th>Sites</th>
              <th>Municípios com site</th><th>% dos municípios</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.operadora} className={destaque(l.operadora)}>
                <td>{operadoras[l.operadora]}</td>
                <td className="celula-barra">
                  <span className="trilho">
                    <span className="preenchimento" style={{
                      width: `${(l.participacao / maior) * 100}%`,
                      background: corDaOperadora(operadoras[l.operadora], paleta),
                    }} />
                  </span>
                  <span>{formatarPercentual(l.participacao)}</span>
                </td>
                <td>{formatarInteiro(l.sites)}</td>
                <td>{formatarInteiro(l.municipios)}</td>
                <td>{parte(l.municipios, municipiosNoFiltro)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Tecnologias por operadora</h2>
        <p className="ajuda">
          Percentual dos sites de cada operadora nos locais filtrados. Não usa o filtro de tecnologia.
        </p>
        <table>
          <thead>
            <tr>
              <th>Operadora</th><th>Sites</th>
              {GERACOES.map((g) => <th key={g.nome}>Com {g.nome}</th>)}
              <th>Municípios com 5G</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.operadora} className={destaque(l.operadora)}>
                <td>{operadoras[l.operadora]}</td>
                <td>{formatarInteiro(l.base)}</td>
                {l.porGeracao.map((n, k) => <td key={GERACOES[k].nome}>{parte(n, l.base)}</td>)}
                <td>{formatarInteiro(l.municipios5g)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Cobertura estimada por operadora</h2>
        <p className="ajuda">
          Estimativa da Anatel ({cobertura.periodo.replace("-", "/")}) nos locais filtrados, sobre a base do
          Censo. Não usa o filtro de tecnologia. “Todas” é a união das operadoras. O arquivo de cobertura
          também traz nomes sem site nesta tabela, como LIGUE e SUMICITY, que entram só em “Todas”.
          “Sem dado” indica que o arquivo não traz a combinação de operadora e tecnologia.
        </p>
        <div className="grupo" role="group" aria-label="Medida de cobertura">
          {(Object.keys(MEDIDAS) as Medida[]).map((k) => (
            <button key={k} type="button" aria-pressed={medida === k} onClick={() => setMedida(k)}>
              % {k === "pessoas" ? "dos moradores" : "da área"}
            </button>
          ))}
        </div>
        <table>
          <thead>
            <tr>
              <th>Operadora</th>
              {Object.values(SINAIS).map((s) => <th key={s}>{s}</th>)}
            </tr>
          </thead>
          <tbody>
            {cobertos.map((linha) => (
              <tr key={linha.nome} className={destaque(operadoras.indexOf(linha.nome))}>
                <td>{linha.nome}</td>
                {linha.valores.map((v, k) => (
                  <td key={k}>{v === null ? "sem dado" : formatarPercentual(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {ufs.length > 0 && (
        <section>
          <h2>Divisão por estado</h2>
          <p className="ajuda">Sites no recorte, do estado com mais sites para o com menos.</p>
          <p className="chaves">
            {grupos.map((g) => <span key={g.nome}><i style={{ background: g.cor }} />{g.nome}</span>)}
          </p>
          <table>
            <thead>
              <tr>
                <th>UF</th><th className="celula-divisao">Divisão</th>
                {grupos.map((g) => <th key={g.nome}>{g.nome}</th>)}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {ufs.map((u) => {
                const valores = principais.map((i) => u.porOperadora[i]);
                valores.push(u.total - valores.reduce((a, b) => a + b, 0));
                return (
                  <tr key={u.uf}>
                    <td>{u.uf}</td>
                    <td className="celula-divisao">
                      <span className="divisao">
                        {valores.map((v, k) => v > 0 && (
                          <span key={grupos[k].nome} style={{ flexGrow: v, background: grupos[k].cor }}
                            title={`${grupos[k].nome}: ${formatarInteiro(v)} (${parte(v, u.total)})`} />
                        ))}
                      </span>
                    </td>
                    {valores.map((v, k) => <td key={grupos[k].nome}>{formatarInteiro(v)}</td>)}
                    <td>{formatarInteiro(u.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
