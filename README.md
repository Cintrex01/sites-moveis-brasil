# ERBs de telefonia móvel no Brasil

Dados públicos da Anatel e do IBGE em um mapa interativo.

**Termos.** A contagem é de **ERBs** (estações rádio base): cada número de estação do arquivo da Anatel, como no
painel da Anatel e na Teleco. Um **ponto** do mapa é uma operadora em uma coordenada (nos arquivos e no banco, ainda
chamado `site`) e reúne as ERBs dela naquele lugar. Um **local físico** é a coordenada, de qualquer operadora.
O filtro de tecnologia vale para cada ERB; uma ERB pode ter mais de uma tecnologia.

- `pipeline/`: baixa e trata os dados (estações, municípios e cobertura)
- `web/`: aplicação web com Next.js e MapLibre
- `dados/`: CSVs tratados e malhas, prontos para um banco de dados
- `banco/`: esquema, carga e consultas de referência para PostgreSQL
- [`docs/GUIA-REPLICACAO.md`](docs/GUIA-REPLICACAO.md): como refazer o projeto com Flask, Angular e PostgreSQL
- [`CHANGELOG.md`](CHANGELOG.md): o que mudou a cada versão

## Aplicação web

Depois de gerar os dados (seção abaixo):

```powershell
.venv\Scripts\python pipeline\export_web.py  # gera web\public\data
cd web
npm install                                  # só na primeira vez
npm run dev                                  # http://localhost:3000
```

`npm run build` gera o site estático em `web/out`. Verificações: `npm test` e `npm run typecheck`. Para
testar o build fora do `npm run dev`, use um servidor que aceite pedidos parciais (`Range`) e sirva `.mjs`
como JavaScript; o `python -m http.server` não atende.

O mapa base vem do [OpenFreeMap](https://openfreemap.org) e precisa de internet.

### Interface

- **Layout:** menu lateral, filtros recolhíveis, mapa em tela cheia e totais sobre o mapa.
- **Busca:** número de estação da Anatel ou nome de município. Pela estação, limpa os filtros, centraliza o
  mapa no site e abre os detalhes. O índice (`estacoes.json`) só é baixado na primeira busca.
- **Detalhe do site:** um cartão por tecnologia, seções recolhíveis e atalhos para abrir no Google Maps,
  copiar a coordenada e copiar o link do site (`?estacao=<número>`). Os dados vêm em blocos de 500 sites
  (`detalhes/<bloco>.json`).
- **Temas:** claro e escuro; segue o aparelho, com troca no menu (`web\lib\tema.ts`; cores em `visual.ts`).
- **Exportação:** um aviso mostra o progresso até o arquivo ser entregue ao navegador.
- **Limpar filtros:** no topo do painel (no rodapé, no celular) e como atalho sobre o mapa. Mantém a
  posição do mapa; o botão **Brasil** volta à visão inicial sem mexer nos filtros.
- **Celular (até 800 px):** menu ☰, painéis que sobem de baixo e tabelas em cartões.
- **Movimento e teclado:** tela de abertura, transições (respeitando a opção de reduzir movimento), `Esc`
  fecha os painéis.

A aba **Sobre os dados** descreve fontes, campos, regras, limitações e tecnologias. O texto está em
`web\components\VistaSobre.tsx` e precisa acompanhar mudanças no tratamento ou nos cálculos; datas e
contagens são lidas dos dados.

### Mapa

- Abre em **Sites**; Estados, Municípios e Por operadora são visões agregadas. Clicar em um estado mostra os
  municípios dele, e clicar em um município mostra os sites.
- Em **Sites**, operadoras na mesma coordenada viram anéis concêntricos.
- Os pontos vêm de `sites.pmtiles`, gerado por `pipeline\blocos.py`: o navegador baixa só os blocos da área
  visível e filtra no próprio mapa (`web\lib\pontos.ts`). A hospedagem precisa aceitar pedidos parciais
  (`Range`). Na ordem de desenho, use poucos valores distintos: um valor por ponto trava a página.
- Nas visões agregadas, **Quantidade de sites** aparece em círculos proporcionais; as demais métricas colorem
  as áreas. **Por operadora** mostra um mapa por operadora com a participação em cada área.
- No filtro de tecnologia, **Contém** exige todas as marcadas, **Somente** exige exatamente as marcadas e
  **Sem** exclui sites com qualquer uma delas. A cor "% dos sites no filtro de tecnologia" é calculada sobre
  os sites que atendem os filtros de local e operadora.
- `pipeline\geo.py` compara cada coordenada com o município declarado; acima de 500 m o site é sinalizado.

### Visões, exportação e link

| Visão | Local | Operadora | Tecnologia |
|---|---|---|---|
| Mapa | aplica | aplica | aplica |
| Comparativo | aplica | só realça | aplica na participação e na divisão por estado |
| Lacunas | aplica | aplica (ver abaixo) | não aplica: o tipo de lacuna define a tecnologia |

Em **Lacunas**, "uma só operadora" considera todas as operadoras e, havendo marcadas, lista os municípios
cuja única operadora está entre elas. Os demais tipos consideram apenas as marcadas. "Sem 5G" e "Sem 4G"
contam sites licenciados; "População sem sinal" usa a cobertura estimada.

**Exportar CSV** baixa o que a visão mostra (sites, comparativo ou lacunas), com `;` como separador e
vírgula decimal. O endereço da página guarda filtros e visão; um link `localhost` só abre na própria
máquina.

## Publicação

Publicado em <https://sites-moveis-brasil.vercel.app> (acesso público), no projeto `sites-moveis-brasil` da
Vercel. O build é feito nesta máquina, porque os dados em `web\public\data` não fazem parte do código.

Para publicar dados ou código novos, depois de atualizar os dados (seção abaixo):

```powershell
cd web
npm test
vercel pull --yes --environment=production
vercel build --prod
vercel deploy --prebuilt --prod
```

`vercel deploy --prebuilt --prod` altera o site público na hora. Para voltar à versão anterior:
`vercel rollback`.

## Como atualizar os dados

```powershell
py -3.13 -m venv .venv                                  # só na primeira vez
.venv\Scripts\python -m pip install -r requirements.txt # só na primeira vez
.venv\Scripts\python pipeline\download.py
.venv\Scripts\python pipeline\build.py
.venv\Scripts\python pipeline\cobertura.py
.venv\Scripts\python pipeline\export_web.py
.venv\Scripts\python -m pytest -q
```

O download ocupa cerca de 1,5 GB em `data/raw`. Os zips da Anatel só são baixados de novo quando há versão
nova.

## Saídas (`data/processed`)

| Arquivo | Conteúdo |
|---|---|
| `sites.parquet` | uma linha por ponto (operadora + coordenada) |
| `estacoes.parquet` | uma linha por ERB: ponto e máscara de tecnologias |
| `emissoes.parquet` | frequências e largura de banda distintas de cada site |
| `cobertura.parquet` | cobertura estimada por município, operadora e tecnologia, no trimestre mais recente |
| `municipios.parquet` | todos os municípios do IBGE, com região, DDD, população e ranking |
| `qualidade.json` | contagens e indicadores de qualidade da última execução |

O build falha, sem sobrescrever as saídas, se houver menos de 50 mil estações ou se mais de 1% dos
registros ficar sem município, coordenada ou população.

## Cobertura

Estimativa da Anatel por município, sobre a base do Censo, atualizada por trimestre. Não é medição em campo
e tem data diferente da base de sites.

- `Todas` é a união das operadoras. Com várias operadoras marcadas, a aplicação usa a **maior** cobertura
  entre elas em cada município, um piso para a união real.
- Médias de estado e Brasil são ponderadas pelos moradores ou pela área.
- O arquivo não cobre AMAZONIA 5G e GIGA+, e traz nomes sem site correspondente (LIGUE, SUMICITY), sem
  equivalência feita.

## Definições

- **Site:** operadora + coordenada arredondada em 5 casas (cerca de 1 m). Pontos a poucos metros um do
  outro contam como sites distintos.
- **Local físico (`local_id`):** a coordenada, juntando operadoras.
- **Coordenada da estação:** a mais frequente entre suas linhas. `coord_divergente` marca diferenças
  acima de cerca de 1 km.
- **Município:** o mais frequente nas linhas da estação, como declarado na Anatel. `fora_do_municipio`
  marca coordenadas a mais de 500 m do contorno desse município.
- **Top N:** `rank_pop` (população estimada do IBGE, nacional) ou `rank_pop_uf` (dentro da UF).
- **Largura de banda:** vem dos quatro primeiros caracteres da designação de emissão da Anatel.
- **Datas:** `primeiro_licenciamento` é a menor data do site, de qualquer tecnologia. Não indica quando o
  5G foi ativado.

## Filtro por tecnologia

`geracoes_mask` soma 2G=1, 3G=2, 4G=4 e 5G=8.

| Modo | Exemplo | Condição |
|---|---|---|
| contém | tem 4G | `geracoes_mask & 4 <> 0` |
| apenas | só 4G | `geracoes_mask = 4` |
| combinação exata | 4G+5G | `geracoes_mask = 12` |
| sem | sem 5G | `geracoes_mask & 8 = 0` |

## Exemplo

Sites sem 5G por operadora nas 500 cidades mais populosas (DuckDB):

```sql
SELECT operadora, count(*) AS sites
FROM 'data/processed/sites.parquet'
WHERE rank_pop <= 500 AND geracoes_mask & 8 = 0
GROUP BY operadora
ORDER BY sites DESC;
```
