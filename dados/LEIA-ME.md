# Dados de base

Arquivos tratados a partir de fontes públicas, para carregar o PostgreSQL (ver
[guia de replicação](../docs/GUIA-REPLICACAO.md)).

| Arquivo | Conteúdo | Fonte |
|---|---|---|
| `sites.csv` | Um registro por operadora e coordenada | Anatel, estações do SMP (24/11/2026) |
| `emissoes.csv` | Frequências e largura de banda de cada site | Anatel, estações do SMP |
| `cobertura.csv` | Estimativa de cobertura por município | Anatel, cobertura móvel (09/2026) |
| `municipios.csv` | Municípios, população e ranking | IBGE (população de 2026) |
| `malha_*.geojson` | Contornos de estados e municípios | IBGE, API de malhas |

Gerados por `pipeline/exportar_csv.py`. Formato: UTF-8, separador vírgula; listas usam `|`.
