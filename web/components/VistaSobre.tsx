"use client";

import type { Dados } from "../lib/dados.ts";
import { formatarInteiro } from "../lib/visual.ts";
import { useTabelasEmpilhaveis } from "./useTabelasEmpilhaveis.ts";

// Ao mudar o tratamento em pipeline/ ou os calculos em lib/, atualize os textos desta pagina.

const FONTES = [
  {
    orgao: "Anatel",
    nome: "Estações do Serviço Móvel Pessoal",
    url: "https://www.anatel.gov.br/dadosabertos/paineis_de_dados/outorga_e_licenciamento/estacoes_smp.zip",
    uso: "ERBs, operadoras, tecnologias, frequências, coordenadas e endereços",
  },
  {
    orgao: "Anatel",
    nome: "Cobertura móvel por município",
    url: "https://www.anatel.gov.br/dadosabertos/paineis_de_dados/infraestrutura/cobertura_movel.zip",
    uso: "Percentual de moradores e de área com sinal",
  },
  {
    orgao: "IBGE",
    nome: "API de localidades",
    url: "https://servicodados.ibge.gov.br/api/v1/localidades/municipios",
    uso: "Nome, estado e região de cada município",
  },
  {
    orgao: "IBGE",
    nome: "Estimativas de população (tabela 6579, variável 9324)",
    url: "https://sidra.ibge.gov.br/tabela/6579",
    uso: "População, rankings Top N e habitantes por ERB",
  },
  {
    orgao: "IBGE",
    nome: "API de malhas geográficas (qualidades mínima, intermediária e máxima)",
    url: "https://servicodados.ibge.gov.br/api/docs/malhas?versao=4",
    uso: "Contornos do mapa e conferência do município de cada ponto",
  },
  {
    orgao: "OpenFreeMap",
    nome: "Mapa de fundo, com dados do OpenStreetMap",
    url: "https://openfreemap.org",
    uso: "Ruas, rios e nomes de lugares",
  },
];

const CAMPOS_ESTACOES: [string, string][] = [
  ["Número Estação", "Identifica a ERB"],
  ["Empresa Estação", "Operadora"],
  ["Latitude decimal, Longitude decimal", "Posição da ERB"],
  ["Geração", "2G, 3G, 4G ou 5G"],
  ["Faixa Estação", "Faixa em MHz"],
  ["FreqTxMHz, FreqRxMHz", "Frequências de transmissão e recepção, no detalhe do ponto"],
  ["Designação Emissão", "Largura de banda, lida dos quatro primeiros caracteres"],
  ["Tipo de Tecnologia 5G", "Modalidade do 5G (SA, NSA)"],
  ["ClassInfraFisica", "Tipo de infraestrutura"],
  ["Data Primeiro Licenciamento, Data Licenciamento", "Primeiro e último licenciamento do ponto"],
  ["EnderecoEstacao, EndNumero, EndBairro", "Endereço"],
  ["Código IBGE", "Município"],
  ["Código Nacional", "DDD, guardado na base de municípios e ainda sem filtro na tela"],
];

const CAMPOS_COBERTURA: [string, string][] = [
  ["Código Município", "Município"],
  ["Operadora", "Cada operadora e “Todas”, a união delas"],
  ["Tecnologia", "Todas, 2G, 3G, 4G e 5G; combinações como 4G5G são ignoradas"],
  ["Período", "Trimestre de referência"],
  ["% área coberta, % moradores cobertos", "Valores de 0 a 1 no arquivo"],
  ["% domicílios cobertos", "Processado, mas não exibido"],
  ["Área (km2), Moradores", "Pesos das médias de estado e Brasil"],
];

const TECNOLOGIAS: [string, string, string][] = [
  ["Processamento", "Python 3.13", "Download e preparação dos arquivos"],
  ["Processamento", "DuckDB 2.0", "Limpeza, agregação e geração de arquivos Parquet"],
  ["Processamento", "NumPy 2", "Conferência das coordenadas contra os contornos"],
  ["Processamento", "mapbox-vector-tile e PMTiles", "Blocos de pontos por zoom, em um único arquivo"],
  ["Processamento", "pytest 9", "Testes do tratamento de dados"],
  ["Aplicação", "Next.js 16 e React 19", "Interface, publicada como site estático"],
  ["Aplicação", "TypeScript 5.9", "Filtros, cálculos e exportação"],
  ["Aplicação", "MapLibre GL JS 6", "Mapa interativo"],
  ["Aplicação", "PMTiles 4", "Leitura apenas dos blocos de pontos da área visível"],
  ["Aplicação", "HTML e CSS", "Tabelas e gráficos de barras, sem biblioteca de gráficos"],
  ["Aplicação", "Executor de testes do Node.js", "Testes dos filtros e cálculos"],
];

function TabelaDeCampos({ linhas }: { linhas: [string, string][] }) {
  return (
    <table>
      <thead><tr><th>Campo no arquivo</th><th className="texto">Como é usado</th></tr></thead>
      <tbody>
        {linhas.map(([campo, uso]) => (
          <tr key={campo}><td>{campo}</td><td className="texto">{uso}</td></tr>
        ))}
      </tbody>
    </table>
  );
}

export default function VistaSobre({ dados }: { dados: Dados }) {
  const bloco = useTabelasEmpilhaveis<HTMLDivElement>();
  const { meta, cobertura, municipios } = dados;
  const q = meta.qualidade;
  const atualizacao = meta.atualizacaoAnatel
    ? new Date(meta.atualizacaoAnatel).toLocaleDateString("pt-BR") : "não informada";
  const periodo = cobertura.periodo.replace("-", "/");
  const n = (v: number) => formatarInteiro(v);

  return (
    <div className="relatorio sobre" ref={bloco}>
      <section>
        <h2>O que este painel mostra</h2>
        <p>
          ERBs (estações rádio base) de telefonia móvel licenciadas no Brasil e a cobertura estimada de sinal, a
          partir de dados públicos da Anatel e do IBGE. Não é um serviço oficial desses órgãos.
        </p>
        <ul>
          <li>ERBs: arquivo da Anatel de <strong>{atualizacao}</strong>
            {meta.ultimoLicenciamento && <>, com licenciamentos até <strong>{
              meta.ultimoLicenciamento.split("-").reverse().join("/")}</strong></>}.</li>
          <li>Base de ERBs: <strong>{meta.temMosaico
            ? "arquivo aberto mais o Mosaico da Anatel (altura, azimute e ERBs mais recentes)"
            : "somente o arquivo aberto da Anatel, sem altura nem azimute"}</strong>.</li>
          <li>Cobertura: trimestre <strong>{periodo}</strong>.</li>
          <li>População: estimativa do IBGE de <strong>{meta.anoPopulacao}</strong>.</li>
        </ul>
        <p>Os dados não se atualizam sozinhos: mudam quando o processamento é rodado e o site, publicado.</p>
      </section>

      <section>
        <h2>Fontes</h2>
        <table>
          <thead><tr><th>Fonte</th><th className="texto">Órgão</th><th className="texto">Usada para</th></tr></thead>
          <tbody>
            {FONTES.map((f) => (
              <tr key={f.url}>
                <td><a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a></td>
                <td className="texto">{f.orgao}</td>
                <td className="texto">{f.uso}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ajuda">
          Os links de arquivos .zip iniciam o download. O arquivo de estações tem cerca de 90 MB (1 GB aberto)
          e o de cobertura, cerca de 335 MB. Confira os termos de uso de cada fonte antes de redistribuir.
        </p>
      </section>

      <section>
        <h2>A base em números</h2>
        <table>
          <tbody>
            {[
              ["Linhas no arquivo de estações", q.linhas_brutas],
              ["ERBs (estações licenciadas)", q.estacoes],
              ["Pontos no mapa (operadora + local)", q.sites],
              ["Municípios na base do IBGE", municipios.length],
              ["Municípios sem nenhuma ERB", q.municipios_sem_site],
            ].map(([nome, valor]) => (
              <tr key={nome}><td>{nome}</td><td>{n(valor as number)}</td></tr>
            ))}
          </tbody>
        </table>
        <h3>Qualidade dos dados</h3>
        <table>
          <tbody>
            {[
              ["ERBs descartadas por falta de coordenada válida", q.estacoes_sem_coordenada_valida],
              ["Pontos sem tecnologia informada", q.sites_sem_geracao],
              ["Pontos sem tipo de infraestrutura", q.sites_sem_infraestrutura],
              ["Pontos com coordenadas divergentes", q.sites_coordenada_divergente],
              ["Pontos com município divergente", q.sites_municipio_divergente],
              ["Pontos a mais de 500 m do município declarado", q.sites_fora_do_municipio],
            ].map(([nome, valor]) => (
              <tr key={nome}><td>{nome}</td><td>{n(valor as number)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>Informações consideradas</h2>
        <h3>Estações</h3>
        <TabelaDeCampos linhas={CAMPOS_ESTACOES} />
        <p className="ajuda">
          As demais colunas, como CNPJ, número Fistel e designação de emissão, não são usadas.
        </p>
        <h3>Cobertura</h3>
        <TabelaDeCampos linhas={CAMPOS_COBERTURA} />
        <p className="ajuda">
          Usa só o arquivo por município do trimestre mais recente. Os arquivos por setor censitário, o
          histórico trimestral e a base de linhas móveis (acessos) não são usados.
        </p>
      </section>

      <section>
        <h2>Tratamento dos dados</h2>
        <ol>
          <li>Linhas repetidas nas colunas usadas são removidas.</li>
          <li>Coordenadas são arredondadas em 5 casas (cerca de 1 m). As que caem fora do Brasil e das ilhas
            oceânicas são descartadas.</li>
          <li>Cada ERB fica com a coordenada mais frequente em suas linhas. Diferenças acima de cerca de
            1 km são sinalizadas.</li>
          <li>O município vem preenchido só em parte das linhas: vale o código mais frequente da ERB.</li>
          <li>Nomes de operadoras e grafias do tipo de infraestrutura são padronizados.</li>
          <li><strong>A contagem é de ERBs</strong>, como na Anatel e na Teleco: cada número de estação é uma ERB.
            Uma ERB pode ter mais de uma tecnologia; por isso a soma por tecnologia passa do total, e o filtro de
            tecnologia vale para cada ERB.</li>
          <li><strong>Um ponto do mapa é uma operadora em uma coordenada.</strong> ERBs da mesma operadora no
            mesmo lugar formam um só ponto, que mostra quantas são.</li>
          <li>A coordenada é comparada com o contorno do município declarado (malha de qualidade máxima).
            Pontos a mais de 500 m dele são sinalizados no detalhe e no CSV, sem mudar de município.</li>
          <li>No detalhe, as frequências são as combinações distintas de todas as ERBs do ponto. Mais de
            três com a mesma geração e largura aparecem resumidas em um intervalo.</li>
          <li>Na cobertura, códigos que não são municípios (massas d’água) são descartados.</li>
          <li>O processamento é interrompido se faltarem registros demais ou se houver percentuais inválidos.</li>
        </ol>
      </section>

      <section>
        <h2>Como os indicadores são calculados</h2>
        <dl>
          <dt>Locais físicos</dt>
          <dd>Coordenadas distintas, juntando as operadoras.</dd>
          <dt>Municípios com ERB</dt>
          <dd>Municípios com ao menos uma ERB que atende os filtros.</dd>
          <dt>Com 5G</dt>
          <dd>Percentual das ERBs filtradas que têm 5G.</dd>
          <dt>Habitantes por ERB</dt>
          <dd>População estimada pelo IBGE dividida pelas ERBs filtradas.</dd>
          <dt>% das ERBs no filtro de tecnologia</dt>
          <dd>ERBs que atendem o filtro de tecnologia sobre todas as ERBs do local e das operadoras.</dd>
          <dt>Top N municípios</dt>
          <dd>Ordem por população, no país ou dentro de cada estado.</dd>
          <dt>Filtro de tecnologia</dt>
          <dd><strong>Contém</strong>: tem todas as marcadas. <strong>Somente</strong>: tem exatamente as
            marcadas. <strong>Sem</strong>: não tem nenhuma delas.</dd>
          <dt>Cobertura de estado ou Brasil</dt>
          <dd>Média dos municípios ponderada pelos moradores do Censo ou pela área.</dd>
          <dt>Cobertura com várias operadoras marcadas</dt>
          <dd>Vale a maior entre elas em cada município. A união real pode ser maior.</dd>
          <dt>Moradores sem sinal</dt>
          <dd>Moradores do Censo multiplicados pela parcela não coberta.</dd>
          <dt>Lacunas</dt>
          <dd>“Sem 5G” e “Sem 4G” contam ERBs licenciadas; “População sem sinal” usa a cobertura estimada.
            “Uma só operadora” considera as ERBs de todas as operadoras.</dd>
          <dt>Mapa</dt>
          <dd>Quantidades aparecem como círculos com área proporcional ao valor. Proporções colorem as áreas:
            até cinco classes com quantidades parecidas de áreas e, na cobertura, limites fixos de 20%, 50%,
            80%, 95% e 100%. Em “ERBs”, operadoras no mesmo local viram anéis concêntricos.</dd>
          <dt>Por operadora</dt>
          <dd>Um mapa por operadora com a participação dela nas ERBs de cada área, todos na mesma escala.</dd>
        </dl>
      </section>

      {meta.alturaPorOperadora && meta.alturaPorOperadora.length > 0 && (
        <section>
          <h2>Altura das antenas</h2>
          <p>
            Maior altura de antena de cada ERB, em relação ao terreno, segundo o Mosaico da Anatel. A cunha
            colorida que aparece no mapa a partir do zoom 14 mostra a direção (azimute) e a abertura do feixe de
            cada antena; o comprimento é fixo e <strong>não representa alcance de sinal</strong>.
          </p>
          <table>
            <caption className="so-leitor">Altura das antenas por operadora</caption>
            <thead>
              <tr><th scope="col">Operadora</th><th scope="col">ERBs</th><th scope="col">Mediana (m)</th>
                <th scope="col">10% mais baixas até (m)</th><th scope="col">10% mais altas a partir de (m)</th></tr>
            </thead>
            <tbody>
              {meta.alturaPorOperadora.map((o) => (
                <tr key={o.operadora}>
                  <th scope="row">{o.operadora}</th><td>{n(o.erbs)}</td><td>{String(o.mediana).replace(".", ",")}</td>
                  <td>{String(o.p10).replace(".", ",")}</td><td>{String(o.p90).replace(".", ",")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Limitações</h2>
        <ul>
          <li>ERB licenciada não garante equipamento ligado, e a base não mostra o que foi desligado.</li>
          <li>Coordenadas e municípios são declarados à Anatel. A conferência aponta divergências, mas não
            diz qual dos dois está errado.</li>
          <li>Cada ERB é mostrada com a coordenada que a operadora declarou, e ERBs da mesma torre costumam
            diferir em alguns metros. Ao clicar ou buscar, o painel junta as ERBs de pontos a até 10 m um do
            outro, de qualquer operadora.</li>
          <li>O indício de RAN sharing soma duas marcas da Anatel: “Ran Sharing” no tipo de infraestrutura
            e licenciamento em conjunto com outra operadora de celular. A segunda é uma leitura nossa do
            campo “Fistel associado” e não foi confirmada pela Anatel. O compartilhamento de rede real é
            provavelmente maior, e “infraestrutura compartilhada” (torre) é outra coisa.</li>
          <li>Altura, azimute e potência vêm do Mosaico da Anatel, declarados pelas operadoras e sem
            validação de campo. A altura é a da antena em relação ao terreno, não a altura total da torre.</li>
          <li>As datas de licenciamento não indicam quando o 5G foi ativado.</li>
          <li>A cobertura é uma estimativa, não uma medição em campo, e tem data diferente da base de ERBs.</li>
          <li>O arquivo de cobertura não traz todas as operadoras das ERBs e inclui outros nomes, como LIGUE e
            SUMICITY, sem equivalência feita aqui.</li>
          <li>As lacunas não consideram acordos de compartilhamento entre operadoras.</li>
          <li>No mapa do país os contornos são simplificados; os detalhados entram ao escolher um estado ou
            município.</li>
        </ul>
      </section>

      <section>
        <h2>Tecnologias usadas</h2>
        <table>
          <thead><tr><th>Etapa</th><th className="texto">Tecnologia</th><th className="texto">Função</th></tr></thead>
          <tbody>
            {TECNOLOGIAS.map(([etapa, nome, funcao]) => (
              <tr key={nome}><td>{etapa}</td><td className="texto">{nome}</td><td className="texto">{funcao}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="ajuda">
          Não há banco de dados nem servidor de aplicação: o processamento gera arquivos, e os filtros rodam no
          navegador.
        </p>
      </section>
    </div>
  );
}
