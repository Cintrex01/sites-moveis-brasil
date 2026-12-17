"use client";

import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { carregarDetalhe, type Dados, type Detalhe } from "../lib/dados.ts";
import { porTecnologia, type Tecnologia } from "../lib/emissoes.ts";
import { linkDoSite } from "../lib/endereco.ts";
import { GERACOES } from "../lib/filtro.ts";
import { linkGoogleMaps } from "../lib/geo.ts";
import { corDaOperadora, formatarInteiro } from "../lib/visual.ts";
import Icone from "./Icone.tsx";
import { useTema } from "./Tema.tsx";
import { useFolha } from "./useFolha.tsx";

const MAXIMO = 8;

const data = (iso: string) => (iso ? iso.split("-").reverse().join("/") : "não informado");

/** Cartao que abre e fecha, com o essencial visivel mesmo fechado. */
function Secao({ titulo, destaque, resumo, children }: {
  titulo: string;
  destaque?: string;
  resumo?: string;
  children: ReactNode;
}) {
  return (
    <details className="cartao secao">
      <summary>
        <strong>{titulo}</strong>
        <span className="resumo">{destaque && <b>{destaque}</b>}{resumo}</span>
      </summary>
      <div className="corpo">{children}</div>
    </details>
  );
}

function CartaoDaTecnologia({ tecnologia }: { tecnologia: Tecnologia }) {
  const { geracao, faixas, maiorLargura, linhas } = tecnologia;
  return (
    <Secao titulo={geracao === "–" ? "Outras" : geracao}
      destaque={faixas.length ? `${faixas.join(" · ")} MHz` : "Faixa não informada"}
      resumo={maiorLargura && `largura de até ${maiorLargura}`}>
      {linhas.length === 0 ? <p className="ajuda">Frequências não informadas.</p> : (
        <table className="emissoes">
          <caption className="so-leitor">Frequências licenciadas em MHz</caption>
          <thead>
            <tr><th scope="col">TX (MHz)</th><th scope="col">RX (MHz)</th><th scope="col">Largura</th></tr>
          </thead>
          <tbody>
            {linhas.map((l, posicao) => (
              <tr key={posicao}>
                <td>{l.tx}{l.quantidade > 1 && <small>{l.quantidade} frequências</small>}</td>
                <td>{l.rx}</td>
                <td>{l.largura}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Secao>
  );
}

const formatar = (n: number) => String(n).replace(".", ",");

const COMPARTILHAMENTO: Record<string, string> = { sim: "sim", nao: "não", na: "não se aplica" };

/** Altura, azimute e compartilhamento de cada ERB do ponto, vindos do Mosaico da Anatel. */
function Antenas({ detalhe, destaque }: { detalhe: Detalhe; destaque?: string }) {
  const itens = detalhe.estacoes.map((e, i) => ({ estacao: e, erb: detalhe.erbs?.[i] ?? {} }));
  if (!itens.some((x) => x.erb.mos)) return null;
  const alturas = itens.flatMap((x) => x.erb.alt ?? []);
  const resumo = alturas.length
    ? `${formatar(Math.min(...alturas))} a ${formatar(Math.max(...alturas))} m` : "altura não informada";
  return (
    <Secao titulo="Antenas" resumo={resumo}>
      {itens.map(({ estacao, erb }) => (
        <dl key={estacao}>
          <dt>ERB</dt><dd>{estacao === destaque ? <mark>{estacao}</mark> : estacao}</dd>
          <dt>Altura da antena</dt>
          <dd>{erb.alt
            ? erb.alt[0] === erb.alt[1] ? `${formatar(erb.alt[1])} m`
              : `${formatar(erb.alt[0])} a ${formatar(erb.alt[1])} m (varia entre os setores)`
            : "não informada"}</dd>
          <dt>Setores (direção da antena)</dt>
          <dd>
            {erb.set?.length ? (
              <table className="emissoes">
                <caption className="so-leitor">Setores da ERB {estacao}</caption>
                <thead>
                  <tr><th scope="col">Azimute</th><th scope="col">Abertura</th><th scope="col">Transmite</th></tr>
                </thead>
                <tbody>
                  {erb.set.map(([az, ab, tecnologias]) => (
                    <tr key={az}>
                      <td>{az}°</td><td>{ab}°</td>
                      <td>{tecnologias.map((t) => t.replace(":", " ") + " MHz").join(", ") || "não informado"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : erb.az?.length ? erb.az.map((a) => `${a}°`).join(", ") : "não informado"}
          </dd>
          {erb.pot !== undefined && (<><dt>Potência máxima</dt><dd>{formatar(erb.pot)} W</dd></>)}
          <dt>Infraestrutura compartilhada</dt>
          <dd>{COMPARTILHAMENTO[erb.comp ?? ""] ?? "não informado"}</dd>
          <dt>RAN sharing</dt>
          <dd>{erb.ran ? "declarado no tipo de infraestrutura"
            : erb.parceira ? `licenciada em conjunto com ${erb.parceira}` : "sem indício"}</dd>
        </dl>
      ))}
      <p className="ajuda">
        Dados do Mosaico da Anatel, declarados pelas operadoras. A altura é a da antena em relação ao
        terreno. O azimute é a direção para onde a antena aponta (0° é norte, 90° leste) e a abertura é a
        largura do feixe: as cunhas do mapa mostram a direção e não o alcance do sinal.
      </p>
    </Secao>
  );
}

function Atalhos({ coordenada, maps, estacao }: { coordenada: string; maps: string; estacao?: string }) {
  const [confirmacao, setConfirmacao] = useState("");
  useEffect(() => {
    if (!confirmacao) return;
    const espera = setTimeout(() => setConfirmacao(""), 4000);
    return () => clearTimeout(espera);
  }, [confirmacao]);

  const copiar = (texto: string, copiado: string) => {
    // sem https (ou localhost) o navegador nao oferece a area de transferencia
    const pedido = navigator.clipboard?.writeText(texto) ?? Promise.reject(new Error("indisponível"));
    pedido
      .then(() => setConfirmacao(copiado))
      .catch(() => setConfirmacao(`Não foi possível copiar: ${texto}`));
  };

  return (
    <div>
      <div className="atalhos">
        <a href={maps} target="_blank" rel="noopener noreferrer">
          <Icone nome="local" />
          <span>Google Maps<span className="so-leitor"> (abre em outra aba)</span></span>
        </a>
        <button type="button" onClick={() => copiar(coordenada, "Coordenada copiada.")}>
          <Icone nome="copiar" /><span><span className="so-leitor">Copiar </span>Coordenada</span>
        </button>
        <button type="button" disabled={!estacao}
          onClick={() => copiar(
            linkDoSite(window.location.origin + window.location.pathname, estacao!), "Link da ERB copiado.")}>
          <Icone nome="link" /><span><span className="so-leitor">Copiar </span>Link da ERB</span>
        </button>
      </div>
      <p className="confirmacao" role="status">{confirmacao}</p>
    </div>
  );
}

function Site({ dados, indice, detalhe, destaque }: {
  dados: Dados;
  indice: number;
  detalhe: Detalhe | undefined;
  destaque?: string;
}) {
  const { paleta } = useTema();
  const operadora = dados.meta.operadoras[dados.sites.op[indice]];
  const municipio = dados.municipios[dados.sites.mun[indice]];
  const geracoes: string[] = GERACOES.filter((g) => dados.sites.mask[indice] & g.bit).map((g) => g.nome);
  const lat = dados.sites.lat[indice];
  const lon = dados.sites.lon[indice];
  const cor = corDaOperadora(operadora, paleta);
  // no link vale a estacao buscada, se for deste site
  const estacao = destaque && detalhe?.estacoes.includes(destaque) ? destaque : detalhe?.estacoes[0];

  return (
    <article>
      <div className="cartao resumo-do-site" style={{ "--cor-da-operadora": cor } as CSSProperties}>
        <p className="selos">
          <span className="selo"><span className="marca" style={{ background: cor }} />{operadora}</span>
          {geracoes.length ? geracoes.map((g) => <span key={g} className="selo">{g}</span>)
            : <span>Tecnologia não informada</span>}
        </p>
        <h3>{detalhe ? detalhe.endereco || "Endereço não informado" : "Carregando…"}</h3>
        <p>{municipio.nome} ({municipio.uf})</p>
        {detalhe && (
          <p className="numeros">
            {detalhe.estacoes.length > 1 ? "ERBs " : "ERB "}
            {detalhe.estacoes.map((e, posicao) => (
              <Fragment key={e}>
                {posicao > 0 && ", "}
                {e === destaque ? <mark>{e}</mark> : e}
              </Fragment>
            ))}
          </p>
        )}
        <p className="numeros">{lat}, {lon}</p>
      </div>

      <Atalhos coordenada={`${lat}, ${lon}`} maps={linkGoogleMaps(lat, lon)} estacao={estacao} />

      {detalhe && (detalhe.coordDivergente || detalhe.foraMunicipio > 0) && (
        <p className="alerta">
          {detalhe.coordDivergente && "Há registros desta ERB com coordenadas diferentes. "}
          {detalhe.foraMunicipio > 0 && `A coordenada fica a cerca de ${
            formatarInteiro(detalhe.foraMunicipio)} m fora do município declarado.`}
        </p>
      )}

      {detalhe && porTecnologia(geracoes, detalhe.faixas, detalhe.emissoes).map((t) => (
        <CartaoDaTecnologia key={t.geracao} tecnologia={t} />
      ))}

      {detalhe && <Antenas detalhe={detalhe} destaque={destaque} />}

      {detalhe && (
        <Secao titulo="Licenciamento" resumo={`${data(detalhe.primeiro)} a ${data(detalhe.ultimo)}`}>
          <dl>
            <dt>Primeiro licenciamento</dt><dd>{data(detalhe.primeiro)}</dd>
            <dt>Último licenciamento</dt><dd>{data(detalhe.ultimo)}</dd>
          </dl>
        </Secao>
      )}
      {detalhe && (
        <Secao titulo="Infraestrutura" resumo={detalhe.infra.join(", ") || "não informada"}>
          <dl>
            <dt>Tipo de infraestrutura</dt><dd>{detalhe.infra.join(", ") || "não informado"}</dd>
            <dt>Tipo de 5G</dt><dd>{detalhe.tipos5g.join(", ") || "não informado"}</dd>
          </dl>
        </Secao>
      )}
    </article>
  );
}

export default function DetalheSites({ dados, indices, destaque, aoFechar, saindo }: {
  dados: Dados;
  indices: number[];
  destaque?: string; // numero de estacao buscado
  aoFechar: () => void;
  saindo: boolean; // animando o fechamento
}) {
  const [detalhes, setDetalhes] = useState<Map<number, Detalhe>>(new Map());
  const [erro, setErro] = useState("");
  // site mostrado; ao trocar de ponto volta ao primeiro
  const [escolha, setEscolha] = useState({ de: indices, indice: indices[0] });
  const atual = escolha.de === indices ? escolha.indice : indices[0];
  const visiveis = indices.slice(0, MAXIMO);
  const { paleta } = useTema();
  const folha = useFolha(aoFechar);
  const painel = useRef<HTMLElement>(null);

  // o foco entra no painel ao abrir e volta para onde estava ao fechar
  useEffect(() => {
    const anterior = document.activeElement as HTMLElement | null;
    painel.current?.focus({ preventScroll: true });
    return () => {
      if (document.activeElement === document.body) anterior?.focus({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    let ativo = true;
    setErro("");
    Promise.all(indices.slice(0, MAXIMO).map(
      async (i) => [i, await carregarDetalhe(dados.meta, i)] as const))
      .then((pares) => ativo && setDetalhes(new Map(pares)))
      .catch((e: Error) => ativo && setErro(e.message));
    return () => { ativo = false; };
  }, [dados, indices]);

  const erbsNoPonto = indices.reduce((s, i) => s + dados.sites.n[i], 0);
  const operadoraDe = (i: number) => dados.meta.operadoras[dados.sites.op[i]];
  // a mesma operadora pode aparecer mais de uma vez em pontos muito proximos
  const nomeNaEscolha = (i: number) => {
    const iguais = visiveis.filter((x) => operadoraDe(x) === operadoraDe(i));
    return iguais.length > 1 ? `${operadoraDe(i)} ${iguais.indexOf(i) + 1}` : operadoraDe(i);
  };

  return (
    <section ref={painel} tabIndex={-1} aria-label="Detalhes das ERBs"
      className={`detalhe ${folha.classe}${saindo ? " saindo" : ""}`}>
      {folha.alca}
      <header>
        <h2>{erbsNoPonto === 1 ? "1 ERB neste ponto" : `${erbsNoPonto} ERBs neste ponto`}</h2>
        <button type="button" onClick={aoFechar} aria-label="Fechar detalhes">×</button>
      </header>
      {visiveis.length > 1 && (
        <div className="escolha-do-site" role="group" aria-label="Operadora mostrada">
          {visiveis.map((i) => (
            <button key={i} type="button" aria-pressed={i === atual}
              onClick={() => setEscolha({ de: indices, indice: i })}>
              <span className="marca" style={{ background: corDaOperadora(operadoraDe(i), paleta) }} />
              {nomeNaEscolha(i)}
            </button>
          ))}
        </div>
      )}
      {erro && <p className="alerta" role="alert">Não foi possível carregar os detalhes: {erro}</p>}
      <Site key={atual} dados={dados} indice={atual} detalhe={detalhes.get(atual)} destaque={destaque} />
      {indices.length > MAXIMO && <p className="ajuda">Mostrando {MAXIMO}. Aproxime o mapa para separar os demais.</p>}
    </section>
  );
}
