# Sites de telefonia móvel no Brasil

Dados públicos da Anatel e do IBGE em um mapa interativo.

- `pipeline/`: baixa e trata os dados (estações, municípios e cobertura)
- `web/`: aplicação web com Next.js e MapLibre
- `dados/`: CSVs tratados e malhas, prontos para um banco de dados
- `banco/`: esquema, carga e consultas de referência para PostgreSQL
- [`docs/GUIA-REPLICACAO.md`](docs/GUIA-REPLICACAO.md): como refazer o projeto com Flask, Angular e PostgreSQL

## Aplicação web

Depois de gerar os dados (seção abaixo):

```powershell
.venv\Scripts\python pipeline\export_web.py  # gera web\public\data
cd web
npm install                                  # só na primeira vez
npm run dev                                  # http://localhost:3000
```

`npm run build` gera o site estático em `web/out`. Verificações: `npm test` e `npm run typecheck`.

O mapa base vem do [OpenFreeMap](https://openfreemap.org) e precisa de internet.

No filtro de tecnologia, **Contém** exige todas as marcadas, **Somente** exige exatamente as marcadas e
**Sem** exclui sites com qualquer uma delas. A cor "% dos sites no filtro de tecnologia" é calculada
sobre os sites que atendem os filtros de local e operadora.

A aba **Sobre os dados** descreve fontes, campos, regras, limitações e tecnologias. O texto está em
`web\components\VistaSobre.tsx` e precisa acompanhar mudanças no tratamento ou nos cálculos; datas e
contagens são lidas dos dados.

**Buscar estação** recebe o número de estação da Anatel, limpa os filtros, centraliza o mapa no site e abre
os detalhes. O índice (`estacoes.json`) só é baixado na primeira busca.

### Mapa

- **Quantidade de sites** aparece em círculos proporcionais; as demais métricas colorem as áreas.
- **Por operadora** mostra um mapa por operadora com a participação em cada estado (ou município, com um
  estado escolhido).
- Em **Sites**, operadoras na mesma coordenada viram anéis concêntricos.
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
| `sites.parquet` | uma linha por site |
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
