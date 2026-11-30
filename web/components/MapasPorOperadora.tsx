"use client";

// Um mapa por operadora, na mesma escala: compara participacoes sem depender de zoom.
import { useMemo } from "react";
import { participacaoPorArea } from "../lib/analise.ts";
import type { Dados } from "../lib/dados.ts";
import { classeDe, rotulosDasClasses, type Filtros } from "../lib/filtro.ts";
import { projetar } from "../lib/geo.ts";
import { corDaOperadora, formatarInteiro, formatarPercentual } from "../lib/visual.ts";
import { useTema } from "./Tema.tsx";
import { useMalhaMunicipios } from "./useMalhaMunicipios.ts";

const PRINCIPAIS = ["VIVO", "TIM", "CLARO"];
// classes fixas e iguais em todos os mapas, concentradas onde as grandes operadoras disputam
const LIMITES = [0.2, 0.3, 0.35, 0.4, 1];

export default function MapasPorOperadora({ dados, filtros, aoEscolherUf }: {
  dados: Dados;
  filtros: Filtros;
  aoEscolherUf: (uf: string) => void;
}) {
  const { operadoras } = dados.meta;
  const { paleta } = useTema();
  // com um estado escolhido, o detalhe desce para os municipios dele
  const uf = filtros.uf || dados.municipios.find((m) => m.codigo === filtros.municipio)?.uf || "";
  const porMunicipio = uf !== "";
  const { malha: malhaMunicipios, erro } = useMalhaMunicipios(porMunicipio);

  const areas = useMemo(
    () => participacaoPorArea(dados.sites, dados.municipios, operadoras.length, filtros, porMunicipio),
    [dados, filtros, porMunicipio, operadoras.length],
  );

  const { formas, desenho, nomes } = useMemo(() => {
    const prefixo = dados.municipios.find((m) => m.uf === uf)?.codigo.slice(0, 2);
    const malha = porMunicipio
      ? (malhaMunicipios?.features ?? []).filter((f) => f.properties.codarea.startsWith(prefixo!))
      : dados.malhaUfs.features;
    const desenho = projetar(malha.map((f) => f.geometry));
    const nomes = new Map(dados.municipios.map((m) =>
      porMunicipio ? [m.codigo, m.nome] : [m.codigo.slice(0, 2), m.uf]));
    const formas = malha.map((f) => ({ codigo: f.properties.codarea, d: desenho.caminho(f.geometry) }));
    return { formas, desenho, nomes };
  }, [dados, uf, porMunicipio, malhaMunicipios]);

  const paineis = useMemo(() => {
    const principais = PRINCIPAIS.map((n) => operadoras.indexOf(n)).filter((i) => i >= 0);
    const um = (i: number) => ({ nome: operadoras[i], cor: corDaOperadora(operadoras[i], paleta), indices: [i] });
    if (filtros.operadoras.length) return filtros.operadoras.map(um);
    return [...principais.map(um), {
      nome: "Demais",
      cor: paleta.outras,
      indices: operadoras.map((_, i) => i).filter((i) => !principais.includes(i)),
    }];
  }, [operadoras, filtros.operadoras, paleta]);

  const totalGeral = [...areas.values()].reduce((s, a) => s + a.total, 0);

  if (porMunicipio && !malhaMunicipios) {
    return (
      <div className="multiplos" role="status">
        {erro ? `Não foi possível carregar os contornos: ${erro}` : "Carregando contornos…"}
      </div>
    );
  }

  return (
    <div className="multiplos">
      <p className="chaves">
        <strong>Participação nos sites de cada {porMunicipio ? "município" : "estado"}</strong>
        {rotulosDasClasses(LIMITES, formatarPercentual, false).map((rotulo, i) => (
          <span key={rotulo}><i style={{ background: paleta.rampa[i] }} />{rotulo}</span>
        ))}
        <span><i style={{ background: paleta.semSite }} />sem site da operadora</span>
      </p>
      <div className="grade">
        {paineis.map((p) => {
          const somar = (porOperadora: number[]) => p.indices.reduce((s, i) => s + porOperadora[i], 0);
          const total = [...areas.values()].reduce((s, a) => s + somar(a.porOperadora), 0);
          return (
            <figure key={p.nome}>
              <figcaption>
                <span className="marca" style={{ background: p.cor }} />
                <strong>{p.nome}</strong>
                {totalGeral > 0 && ` · ${formatarPercentual(total / totalGeral)} no recorte`}
              </figcaption>
              <svg viewBox={`0 0 ${desenho.largura} ${desenho.altura}`} role="img"
                aria-label={`Participação de ${p.nome} por área`}>
                {formas.map(({ codigo, d }) => {
                  const area = areas.get(codigo);
                  const valor = area ? somar(area.porOperadora) : 0;
                  const cor = !area ? "transparent"
                    : valor === 0 ? paleta.semSite : paleta.rampa[classeDe(valor / area.total, LIMITES)];
                  return (
                    <path key={codigo} d={d} fill={cor} className={porMunicipio ? undefined : "clicavel"}
                      onClick={porMunicipio ? undefined : () => aoEscolherUf(nomes.get(codigo)!)}>
                      <title>
                        {area
                          ? `${nomes.get(codigo)}: ${formatarPercentual(valor / area.total)} ` +
                            `(${formatarInteiro(valor)} de ${formatarInteiro(area.total)} sites)`
                          : `${nomes.get(codigo)}: sem site no recorte`}
                      </title>
                    </path>
                  );
                })}
              </svg>
            </figure>
          );
        })}
      </div>
      <p className="ajuda">
        Segue os filtros de local e tecnologia. Marcar operadoras mostra um mapa para cada marcada; a
        participação continua calculada sobre todas. Passe o mouse para ver os números
        {porMunicipio ? "." : " ou clique num estado para ver os municípios."}
      </p>
    </div>
  );
}
