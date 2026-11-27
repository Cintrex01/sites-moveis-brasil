# Guia de replicação: Flask, Angular e PostgreSQL

Como refazer este projeto usando os CSVs prontos de `dados/` como base, sem baixar nada da Anatel.

> **O que já foi conferido:** os CSVs e as consultas de `banco/consultas.sql` foram executados com DuckDB e
> reproduzem os números do painel atual. Os scripts de PostgreSQL (`esquema.sql`, `carregar.sql`) e os
> trechos de Flask e Angular **ainda não foram executados**. Trate-os como ponto de partida e valide cada
> fase com os critérios de aceite.

## Sumário

1. [Arquitetura](#1-arquitetura)
2. [Pré-requisitos](#2-pré-requisitos)
3. [Dados de entrada](#3-dados-de-entrada)
4. [Banco de dados](#4-banco-de-dados)
5. [Backend com Flask](#5-backend-com-flask)
6. [Frontend com Angular](#6-frontend-com-angular)
7. [Regras de negócio](#7-regras-de-negócio)
8. [Cruzamento com dados internos](#8-cruzamento-com-dados-internos)
9. [Implantação nos servidores da empresa](#9-implantação-nos-servidores-da-empresa)
10. [Fases e critérios de aceite](#10-fases-e-critérios-de-aceite)

## 1. Arquitetura

```
dados/*.csv ──psql──> PostgreSQL ──SQL──> API Flask (/api) ──JSON──> Angular + MapLibre
dados/*.geojson ───────────────────────────────────────────────────> assets do Angular
```

| Hoje (neste repositório) | No projeto novo |
|---|---|
| `pipeline/download.py`, `build.py`, `cobertura.py` | Não se aplica: os CSVs já vêm tratados |
| `pipeline/export_web.py` (gera JSON) | `banco/carregar.sql` + API |
| `web/lib/filtro.ts`, `analise.ts`, `cobertura.ts` | SQL chamado pela API |
| `web/lib/dados.ts` | Serviço HTTP do Angular |
| `web/lib/geo.ts`, `visual.ts` | Copiar para o Angular (TypeScript puro) |
| `web/lib/endereco.ts` | Query params do Angular Router |
| `web/lib/csv.ts`, `exportacao.ts` | Endpoints de exportação no Flask |
| `web/components/*.tsx` | Componentes Angular |

Estrutura sugerida:

```
projeto/
  banco/      esquema.sql, carregar.sql, consultas.sql
  dados/      CSVs e malhas
  backend/    app/ (Flask), tests/
  frontend/   Angular
```

## 2. Pré-requisitos

- PostgreSQL 14 ou superior (com `psql`)
- Python 3.12 ou superior
- Node.js em versão LTS aceita pelo Angular escolhido, e Angular CLI
- Acesso à internet para o mapa de fundo (ver [implantação](#9-implantação-nos-servidores-da-empresa))

PostGIS **não** é necessário: as telas usam latitude e longitude em colunas comuns.

## 3. Dados de entrada

Base de sites da Anatel de **24/11/2026**, cobertura de **09/2026**, população do IBGE de **2026**.
CSV em UTF-8, separado por vírgula, ponto decimal. Listas dentro de uma célula usam `|`.

### `sites.csv` (111.508 linhas)

Um site é **operadora + coordenada** (arredondada em 5 casas, cerca de 1 m).

| Coluna | Significado |
|---|---|
| `site_id` | Identificador interno (operadora + coordenada). Muda se a coordenada mudar |
| `local_id` | Igual para sites de operadoras diferentes na mesma coordenada |
| `operadora` | Nome da operadora |
| `lat`, `lon` | Coordenada decimal |
| `codigo_ibge` | Município declarado |
| `geracoes_mask` | Soma de 2G=1, 3G=2, 4G=4, 5G=8 (vai para a coluna `geracoes`) |
| `faixas_mhz` | Lista de faixas, ex.: `700\|1800` |
| `geracao_faixa` | Lista `geração:faixa`, ex.: `4G:700` |
| `tipos_5g` | `SA`, `NSA`, `SA-NSA` |
| `infraestrutura` | `Greenfield`, `Rooftop`, `Indoor` etc. |
| `primeiro_licenciamento`, `ultimo_licenciamento` | Datas `AAAA-MM-DD` |
| `endereco` | Logradouro, número e bairro |
| `estacoes` | **Números de estação da Anatel** do site |
| `coord_divergente` | A estação tinha coordenadas com mais de cerca de 1 km de diferença |
| `municipio_divergente` | Registros com municípios diferentes |
| `metros_fora_municipio` | Distância até o município declarado (vazio se não conferido) |
| `fora_do_municipio` | Mais de 500 m fora |

### `municipios.csv` (5.571 linhas)

Código, nome, UF, região, regiões imediata e intermediária, DDD, população e posição no ranking por
população (`rank_pop` nacional, `rank_pop_uf` no estado). A coluna `municipio` vira `nome` na tabela.

### `cobertura.csv` (233.940 linhas)

Estimativa por município, operadora e tecnologia. `Todas` em `operadora` é a união das operadoras; `Todas`
em `tecnologia` é qualquer geração. Percentuais são frações de 0 a 1. Não é medição em campo.

### Malhas (`*.geojson`, IBGE)

`malha_ufs`, `malha_municipios` (simplificada) e `malha_detalhada`. O código da área está em
`properties.codarea` (2 dígitos para UF, 7 para município).

### Atualizar os dados no futuro

Substitua os CSVs mantendo as mesmas colunas **na mesma ordem**, ajuste a data em `banco/carregar.sql` e
rode a carga de novo. Neste repositório, `python pipeline/exportar_csv.py` gera os arquivos a partir de
`data/processed`.

## 4. Banco de dados

Na raiz do repositório (usuário com permissão para criar o banco):

```bash
createdb -E UTF8 sites
psql -v ON_ERROR_STOP=1 -d sites -f banco/esquema.sql
psql -v ON_ERROR_STOP=1 -d sites -f banco/carregar.sql
```

No Windows, os mesmos comandos funcionam no PowerShell com o `bin` do PostgreSQL no `PATH`.

Crie um usuário **somente leitura** para a aplicação (defina a senha fora do repositório, com `\password`):

```sql
CREATE ROLE sites_app LOGIN;
GRANT CONNECT ON DATABASE sites TO sites_app;
GRANT USAGE ON SCHEMA public TO sites_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO sites_app;
```

Conferência esperada ao fim da carga:

| Tabela | Linhas |
|---|---|
| `municipio` | 5.571 |
| `site` | 111.508 |
| `estacao` | 114.459 |
| `cobertura` | 233.940 |

## 5. Backend com Flask

```bash
cd backend
python -m venv .venv
# Linux: source .venv/bin/activate     Windows: .venv\Scripts\activate
pip install flask "psycopg[binary,pool]" pytest
```

```
backend/app/
  __init__.py   cria a aplicação
  db.py         pool de conexões
  filtros.py    monta o WHERE a partir da URL
  rotas.py      endpoints
```

### Contrato da API

Os filtros são os mesmos da URL do painel atual:

| Parâmetro | Exemplo | Significado |
|---|---|---|
| `op` | `VIVO,TIM` | Operadoras; vazio = todas |
| `regiao`, `uf`, `mun` | `Sudeste`, `MG`, `3170206` | Local |
| `top`, `escopo` | `50`, `brasil` ou `uf` | Maiores municípios por população |
| `tec`, `modo` | `8`, `contem`, `somente` ou `sem` | Máscara de tecnologia |

| Endpoint | Resposta |
|---|---|
| `GET /api/opcoes` | Operadoras (da com mais sites para a com menos), municípios, data da base e período da cobertura |
| `GET /api/resumo` | Totais dos cartões e contagem por operadora |
| `GET /api/mapa?nivel=uf\|municipio` | Por área: recorte, base, população e cobertura |
| `GET /api/pontos` | Sites para a visão de pontos, com limite de área (`bbox`) |
| `GET /api/sites/<site_id>` | Detalhes de um site e dos vizinhos no mesmo local |
| `GET /api/estacoes/<numero>` | Site de uma estação (busca) |
| `GET /api/comparativo` | Tabela por operadora e divisão por estado |
| `GET /api/lacunas?tipo=sem5g` | Lista de municípios da lacuna |
| `GET /api/exportar/{sites,comparativo,lacunas}.csv` | Arquivo CSV |

### Aplicação e conexão

```python
# app/__init__.py
import os

from flask import Flask

from .db import criar_pool
from .rotas import api


def criar_app():
    app = Flask(__name__)
    # ex.: postgresql://sites_app@localhost/sites (senha em variável de ambiente ou .pgpass)
    app.extensions["pool"] = criar_pool(os.environ["DATABASE_URL"])
    app.register_blueprint(api, url_prefix="/api")
    return app
```

```python
# app/db.py
from flask import current_app
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool


def criar_pool(url):
    return ConnectionPool(url, kwargs={"row_factory": dict_row}, open=True)


def consultar(sql, parametros=None):
    with current_app.extensions["pool"].connection() as conexao:
        return conexao.execute(sql, parametros).fetchall()
```

### Filtros

Valores da URL entram **sempre como parâmetros**, nunca concatenados no SQL.

```python
# app/filtros.py
from flask import abort

MODOS = {
    "contem": "s.geracoes & %(tec)s::int = %(tec)s::int",
    "somente": "s.geracoes = %(tec)s::int",
    "sem": "s.geracoes & %(tec)s::int = 0",
}


def inteiro(args, nome, maximo):
    texto = args.get(nome, "")
    if not texto:
        return 0
    if not texto.isdecimal() or int(texto) > maximo:
        abort(400, f"parametro invalido: {nome}")
    return int(texto)


def montar(args):
    """Devolve (condicoes por grupo, parametros). Os grupos permitem ignorar um filtro."""
    parametros = {}
    local, operadora, tecnologia = ["TRUE"], ["TRUE"], ["TRUE"]

    for nome, coluna in (("regiao", "m.regiao"), ("uf", "m.uf"), ("mun", "m.codigo_ibge")):
        if args.get(nome):
            local.append(f"{coluna} = %({nome})s")
            parametros[nome] = args[nome]

    top = inteiro(args, "top", 6000)
    if top:
        coluna = "m.rank_pop_uf" if args.get("escopo") == "uf" else "m.rank_pop"
        local.append(f"{coluna} <= %(top)s")
        parametros["top"] = top

    if args.get("op"):
        operadora.append("s.operadora = ANY(%(op)s)")
        parametros["op"] = args["op"].split(",")

    tec = inteiro(args, "tec", 15)
    if tec:
        modo = args.get("modo", "contem")
        if modo not in MODOS:
            abort(400, "parametro invalido: modo")
        tecnologia.append(MODOS[modo])
        parametros["tec"] = tec

    juntar = " AND ".join
    return {"local": juntar(local), "operadora": juntar(operadora),
            "tecnologia": juntar(tecnologia)}, parametros
```

### Endpoints principais

```python
# app/rotas.py
from flask import Blueprint, abort, jsonify, request

from .db import consultar
from .filtros import montar

api = Blueprint("api", __name__)


@api.get("/resumo")
def resumo():
    f, p = montar(request.args)
    base = "FROM site s JOIN municipio m USING (codigo_ibge)"
    onde = f"{f['local']} AND {f['operadora']} AND {f['tecnologia']}"
    totais = consultar(f"""
        SELECT count(*) AS sites, count(DISTINCT s.local_id) AS locais,
               count(DISTINCT s.codigo_ibge) AS municipios_com_site,
               count(*) FILTER (WHERE s.geracoes & 8 > 0) AS com_5g
        {base} WHERE {onde}""", p)[0]
    totais["municipios_no_filtro"] = consultar(
        f"SELECT count(*) AS n FROM municipio m WHERE {f['local']}", p)[0]["n"]
    # os numeros por operadora ignoram o filtro de operadora
    totais["por_operadora"] = consultar(f"""
        SELECT s.operadora, count(*) AS sites {base}
        WHERE {f['local']} AND {f['tecnologia']}
        GROUP BY s.operadora ORDER BY sites DESC""", p)
    return jsonify(totais)


@api.get("/mapa")
def mapa():
    f, p = montar(request.args)
    nivel = request.args.get("nivel", "uf")
    colunas = {"uf": "left(m.codigo_ibge, 2)", "municipio": "m.codigo_ibge"}
    if nivel not in colunas:
        abort(400, "nivel invalido")
    # agrega por municipio antes, para nao repetir a populacao no join
    linhas = consultar(f"""
        WITH contagem AS (
            SELECT s.codigo_ibge, count(*) AS base,
                   count(*) FILTER (WHERE {f['tecnologia']}) AS recorte
            FROM site s WHERE {f['operadora']}
            GROUP BY s.codigo_ibge
        )
        SELECT {colunas[nivel]} AS codarea,
               sum(coalesce(c.recorte, 0))::int AS recorte,
               sum(coalesce(c.base, 0))::int AS base,
               sum(m.populacao)::bigint AS populacao
        FROM municipio m LEFT JOIN contagem c USING (codigo_ibge)
        WHERE {f['local']}
        GROUP BY 1""", p)
    return jsonify(linhas)


@api.get("/pontos")
def pontos():
    f, p = montar(request.args)
    try:
        oeste, sul, leste, norte = map(float, request.args["bbox"].split(","))
    except (KeyError, ValueError):
        abort(400, "informe bbox=oeste,sul,leste,norte")
    p.update(oeste=oeste, sul=sul, leste=leste, norte=norte)
    # escala > 1 transforma sites no mesmo local em aneis; a operadora maior fica por fora
    linhas = consultar(f"""
        WITH ordem AS (
            SELECT operadora, rank() OVER (ORDER BY count(*) DESC, operadora) AS posicao
            FROM site GROUP BY operadora
        )
        SELECT s.site_id, s.operadora, s.lat, s.lon,
               (1 + 0.8 * (count(*) OVER local_
                           - row_number() OVER (local_ ORDER BY o.posicao)))::float AS escala
        FROM site s
        JOIN municipio m USING (codigo_ibge)
        JOIN ordem o USING (operadora)
        WHERE {f['local']} AND {f['operadora']} AND {f['tecnologia']}
          AND s.lat BETWEEN %(sul)s AND %(norte)s
          AND s.lon BETWEEN %(oeste)s AND %(leste)s
        WINDOW local_ AS (PARTITION BY s.local_id)""", p)
    return jsonify(linhas)


@api.get("/estacoes/<numero>")
def estacao(numero):
    linhas = consultar("""
        SELECT s.site_id, s.local_id, s.operadora, s.lat, s.lon, s.codigo_ibge,
               m.nome AS municipio, m.uf
        FROM estacao e
        JOIN site s USING (site_id)
        JOIN municipio m USING (codigo_ibge)
        WHERE e.numero = %s""", (numero,))
    if not linhas:
        abort(404, "estacao nao encontrada")
    return jsonify(linhas[0])
```

Compacte as respostas (gzip no Nginx ou IIS): a visão de pontos de uma área grande é volumosa.

### Comparativo

Ignora o filtro de operadora. `base` usa só o local; `sites` usa local e tecnologia.

```sql
SELECT s.operadora,
       count(*) AS base,
       count(*) FILTER (WHERE {tecnologia}) AS sites,
       count(*) FILTER (WHERE s.geracoes & 1 > 0) AS com_2g,
       count(*) FILTER (WHERE s.geracoes & 2 > 0) AS com_3g,
       count(*) FILTER (WHERE s.geracoes & 4 > 0) AS com_4g,
       count(*) FILTER (WHERE s.geracoes & 8 > 0) AS com_5g,
       count(DISTINCT s.codigo_ibge) FILTER (WHERE {tecnologia}) AS municipios,
       count(DISTINCT s.codigo_ibge) FILTER (WHERE s.geracoes & 8 > 0) AS municipios_5g
FROM site s JOIN municipio m USING (codigo_ibge)
WHERE {local}
GROUP BY s.operadora
ORDER BY sites DESC, base DESC;
```

A participação é `sites` dividido pela soma de `sites`. A divisão por estado agrupa por `m.uf, s.operadora`.

### Lacunas

Uma consulta por município, com os sites e a cobertura. `%(colunas)s` recebe as operadoras marcadas ou
`['Todas']`; `%(sinal)s`, a tecnologia do tipo de lacuna. `{operadora}` é `TRUE` no tipo `umaOperadora`.

```sql
WITH presenca AS (
    SELECT s.codigo_ibge,
           count(*) AS sites,
           count(*) FILTER (WHERE s.geracoes & 4 > 0) AS sites_4g,
           count(*) FILTER (WHERE s.geracoes & 8 > 0) AS sites_5g,
           array_agg(DISTINCT s.operadora) AS operadoras
    FROM site s WHERE {operadora}
    GROUP BY s.codigo_ibge
), sinal AS (
    SELECT codigo_ibge, max(moradores_cobertos) AS fracao, max(moradores) AS moradores
    FROM cobertura
    WHERE tecnologia = %(sinal)s AND operadora = ANY(%(colunas)s)
    GROUP BY codigo_ibge
)
SELECT m.codigo_ibge, m.nome, m.uf, m.regiao, m.populacao, m.rank_pop,
       coalesce(p.sites, 0) AS sites,
       coalesce(p.sites_4g, 0) AS sites_4g,
       coalesce(p.sites_5g, 0) AS sites_5g,
       coalesce(p.operadoras, '{}') AS operadoras,
       m.populacao::float / nullif(p.sites, 0) AS habitantes_por_site,
       c.fracao AS cobertura,
       round((1 - c.fracao) * c.moradores)::bigint AS sem_sinal
FROM municipio m
LEFT JOIN presenca p USING (codigo_ibge)
LEFT JOIN sinal c USING (codigo_ibge)
WHERE {local};
```

Em Python, `'{}'` dentro de uma f-string precisa ser escrito `'{{}}'`.

| Tipo | Entra na lista quando | Ordem (decrescente) | `sinal` |
|---|---|---|---|
| `sem5g` | `sites_5g = 0` | população | 5G |
| `sem4g` | `sites_4g = 0` | população | 4G |
| `semSinal5g` | `sem_sinal > 0` | moradores sem sinal | 5G |
| `semSinal4g` | `sem_sinal > 0` | moradores sem sinal | 4G |
| `umaOperadora` | exatamente uma operadora (e, havendo marcadas, uma delas) | população | Todas |
| `semSite` | `sites = 0` | população | Todas |
| `habitantes` | `sites > 0` | habitantes por site | Todas |

### Cobertura agregada

Para cada município vale o **maior** valor entre as operadoras escolhidas; depois, média ponderada.

```sql
WITH por_municipio AS (
    SELECT c.codigo_ibge,
           max(c.moradores_cobertos) AS fracao,
           max(c.moradores) AS peso          -- para área: area_coberta e area_km2
    FROM cobertura c
    WHERE c.tecnologia = %(sinal)s AND c.operadora = ANY(%(colunas)s)
    GROUP BY c.codigo_ibge
)
SELECT left(m.codigo_ibge, 2) AS codarea,
       sum(p.fracao * p.peso) / nullif(sum(p.peso), 0) AS cobertura
FROM por_municipio p JOIN municipio m USING (codigo_ibge)
WHERE {local}
GROUP BY 1;
```

### Exportação CSV

Formato que o Excel em português abre direto: `;`, vírgula decimal, UTF-8 com BOM. Texto iniciado por
`= + - @` recebe um apóstrofo, para não virar fórmula.

```python
import csv
import io

from flask import Response


def celula(valor):
    if valor is None:
        return ""
    if isinstance(valor, float):
        return str(valor).replace(".", ",")
    if isinstance(valor, str) and valor.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + valor
    return valor


def responder_csv(nome, linhas):
    texto = io.StringIO()
    if linhas:
        escritor = csv.writer(texto, delimiter=";")
        escritor.writerow(linhas[0].keys())
        escritor.writerows([celula(v) for v in linha.values()] for linha in linhas)
    return Response("﻿" + texto.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": f"attachment; filename={nome}"})
```

### Executar

```bash
export DATABASE_URL=postgresql://sites_app@localhost/sites   # PowerShell: $env:DATABASE_URL = "..."
flask --app app:criar_app run --port 5000                    # somente desenvolvimento
```

## 6. Frontend com Angular

```bash
ng new frontend --routing --style=css
cd frontend
npm install maplibre-gl
```

Use componentes standalone e signals.

```
src/app/
  nucleo/       api.service.ts, filtros.service.ts, geo.ts, visual.ts
  painel/       filtros, busca-estacao, mapa, mapas-operadora, detalhe-sites
  relatorios/   comparativo, lacunas
  sobre/
```

Rotas: `/mapa`, `/comparativo`, `/lacunas`, `/sobre`, com os filtros em query params para o link ser
compartilhável.

### Proxy de desenvolvimento

`proxy.conf.json`, indicado em `angular.json` (`serve` → `options` → `proxyConfig`):

```json
{ "/api": { "target": "http://localhost:5000", "secure": false } }
```

### Filtros na URL e serviço de API

```ts
// nucleo/filtros.service.ts
import { Injectable, inject } from "@angular/core";
import { toSignal } from "@angular/core/rxjs-interop";
import { ActivatedRoute, Router } from "@angular/router";

@Injectable({ providedIn: "root" })
export class FiltrosService {
  private rota = inject(ActivatedRoute);
  private router = inject(Router);

  /** op, regiao, uf, mun, top, escopo, tec, modo */
  readonly atuais = toSignal(this.rota.queryParams, { initialValue: {} });

  mudar(mudancas: Record<string, string | number | null>) {
    // null remove o parametro
    this.router.navigate([], { queryParams: mudancas, queryParamsHandling: "merge" });
  }
}
```

```ts
// nucleo/api.service.ts
import { HttpClient, HttpParams } from "@angular/common/http";
import { Injectable, inject } from "@angular/core";

export interface Area { codarea: string; recorte: number; base: number; populacao: number; }

@Injectable({ providedIn: "root" })
export class ApiService {
  private http = inject(HttpClient);

  mapa(filtros: Record<string, string>, nivel: "uf" | "municipio") {
    const params = new HttpParams({ fromObject: { ...filtros, nivel } });
    return this.http.get<Area[]>("/api/mapa", { params });
  }

  estacao(numero: string) {
    return this.http.get<{ site_id: string; lat: number; lon: number; codigo_ibge: string }>(
      `/api/estacoes/${encodeURIComponent(numero)}`);
  }
}
```

Registre `provideHttpClient()` na configuração da aplicação. Ao buscar dados quando os filtros mudam, use
`switchMap` (ou o recurso HTTP reativo da sua versão), para uma resposta antiga não sobrescrever a nova.

### Mapa

- Crie o mapa em `afterNextRender` e chame `remove()` ao destruir o componente.
- Copie o worker do MapLibre para os assets e informe o caminho com `setWorkerUrl`. É o que
  `web/scripts/copy-worker.mjs` faz hoje; confira o nome do arquivo na versão instalada. Sirva `.mjs` com
  tipo `text/javascript`, senão o mapa fica em branco.
- Importe `maplibre-gl/dist/maplibre-gl.css` nos estilos e dê ao contêiner `position: absolute; inset: 0`
  com seletor mais específico que o do MapLibre.
- Fundo: `https://tiles.openfreemap.org/styles/positron`.
- Áreas: fonte GeoJSON com `promoteId: "codarea"` e cores aplicadas por `setFeatureState`.
- Use `web/components/Mapa.tsx` como referência direta: as chamadas do MapLibre são as mesmas.

| Situação | Nível automático |
|---|---|
| Município escolhido ou zoom ≥ 8,5 | Pontos (`/api/pontos` com a área visível) |
| Estado escolhido ou zoom ≥ 5,5 | Municípios |
| Demais | Estados |

### Visualização

| Dado | Forma |
|---|---|
| Quantidade de sites | Círculos proporcionais pela **área** (raio máximo 34 px por UF e 22 px por município, mínimo 2 px), no centroide do maior polígono |
| Habitantes por site, participação | Área colorida em 5 classes por quantis |
| Cobertura | Área colorida com classes fixas: 20, 50, 80, 95 e 100% |
| Por operadora | Um mapa pequeno por operadora, com classes fixas iguais: 20, 30, 35, 40 e 100% |
| Mesmo local | Anéis concêntricos, usando `escala` |

Cores: VIVO `#b0359c`, CLARO `#eb6834`, TIM `#2a78d6`, demais `#6f6d67`. Sem site `#d8d6ce`. Rampa
`#86b6ef`, `#5598e7`, `#2a78d6`, `#1c5cab`, `#104281`. As cores de operadora foram validadas para
daltonismo; sempre mostre legenda ou nome junto.

Raio dos pontos por zoom: 4 → 1,3; 8 → 2,5; 12 → 5; 16 → 9, multiplicado por `escala`. No clique, aceite
uma folga de 14 px e junte os sites a até 4 px do mais próximo.

### Busca por estação

Remova os não dígitos, chame `/api/estacoes/{numero}`, limpe os filtros, selecione o município, voe até o
ponto com zoom 16, abra o detalhe e destaque o número. Em 404, avise que a estação não foi encontrada.

## 7. Regras de negócio

- **Tecnologia:** `contem` exige todas as marcadas; `somente`, exatamente as marcadas; `sem` exclui
  sites com qualquer uma delas.
- **Top N:** ranking de municípios por população, nacional ou dentro de cada estado.
- **Indicadores:** "Sites" é operadora + local; "Locais físicos" conta `local_id` distintos.
- **Participação no filtro de tecnologia:** `recorte / base` da área.

| Visão | Local | Operadora | Tecnologia |
|---|---|---|---|
| Mapa | aplica | aplica | aplica |
| Comparativo | aplica | só realça | aplica na participação e na divisão por estado |
| Lacunas | aplica | aplica | não aplica: o tipo de lacuna define |

- **Cobertura:** não usa o filtro de tecnologia, usa o seletor de sinal. Com várias operadoras vale o maior
  valor por município, que é um limite inferior da união real.
- **Site licenciado não é sinal:** um município pode ter cobertura sem ter site, e o contrário.
- **Transparência:** mantenha uma tela "Sobre os dados" com fontes, datas e limitações
  (`web/components/VistaSobre.tsx` tem o texto atual).

## 8. Cruzamento com dados internos

Use o **número de estação** da Anatel, como texto. Crie a tabela com os nomes do seu cadastro:

```sql
CREATE TABLE cadastro_interno (id_interno text, numero_estacao text,
                               operadora text, lat double precision, lon double precision);

-- situacao de cada registro dos dois lados
SELECT i.id_interno, e.numero AS estacao_anatel, s.operadora, s.lat, s.lon,
       CASE WHEN e.numero IS NULL THEN 'so no cadastro interno'
            WHEN i.id_interno IS NULL THEN 'so na Anatel'
            ELSE 'nos dois' END AS situacao
FROM cadastro_interno i
FULL JOIN estacao e ON e.numero = trim(i.numero_estacao)
LEFT JOIN site s ON s.site_id = e.site_id;
```

Para uma comparação justa, filtre as duas pontas pela operadora da empresa. Para o que não casar pelo
número, procure o site mais próximo (aqui até 100 m):

```sql
SELECT i.id_interno, proximo.site_id, round(proximo.metros) AS metros
FROM cadastro_interno i
CROSS JOIN LATERAL (
    SELECT s.site_id,
           111320 * sqrt(power(s.lat - i.lat, 2)
                         + power((s.lon - i.lon) * cos(radians(i.lat)), 2)) AS metros
    FROM site s
    WHERE s.operadora = i.operadora
      AND s.lat BETWEEN i.lat - 0.001 AND i.lat + 0.001
      AND s.lon BETWEEN i.lon - 0.0011 AND i.lon + 0.0011
    ORDER BY metros LIMIT 1
) proximo
WHERE proximo.metros <= 100;
```

**Dados internos nunca vão para este repositório, que é público.**

## 9. Implantação nos servidores da empresa

1. `ng build` gera os arquivos estáticos (confira a pasta de saída em `angular.json`).
2. Um servidor web entrega o Angular e encaminha `/api` para o Flask:
   - **Linux:** Nginx + `gunicorn "app:criar_app()"` (`pip install gunicorn`).
   - **Windows:** IIS (ou Nginx) + `waitress-serve --call app:criar_app` (`pip install waitress`).
3. Configure o fallback para `index.html` (rotas do Angular), gzip e o tipo MIME de `.mjs`.
4. Não use o servidor de desenvolvimento do Flask em produção.
5. Coloque a autenticação da empresa na frente da aplicação.
6. Guarde a senha do banco em variável de ambiente ou cofre, nunca no código.

**Mapa de fundo:** o OpenFreeMap é externo; o navegador de quem usa precisa alcançá-lo. Em rede fechada,
hospede os tiles internamente ou mostre só as malhas do IBGE sobre fundo liso. Mantenha os créditos
(OpenFreeMap, OpenMapTiles, OpenStreetMap, Anatel e IBGE).

## 10. Fases e critérios de aceite

| Fase | Entrega | Pronto quando |
|---|---|---|
| 1. Banco | Esquema e carga | Contagens da seção 4 e resultados abaixo |
| 2. API | Resumo, mapa, pontos, estação | Testes com `pytest` reproduzindo os números |
| 3. Mapa | Filtros, mapa, detalhe, busca | Mesmo comportamento do painel atual |
| 4. Análises | Comparativo, lacunas, cobertura, CSV | Números iguais aos do painel atual |
| 5. Produção | Servidor, autenticação, atualização | Acesso interno funcionando |

Resultados esperados com os CSVs originais (rode `psql -d sites -f banco/consultas.sql`):

| Consulta | Resultado |
|---|---|
| Sites / locais físicos | 111.508 / 105.670 |
| Municípios com site / sites com 5G | 5.569 / 53,6% |
| Maior operadora | VIVO 37.714, TIM 35.988, CLARO 32.682 |
| Top 50, sem 5G | TIM 3.002, VIVO 2.199, CLARO 851 |
| São Paulo, contém 5G (recorte / base) | 15.533 / 24.533 |
| Municípios sem site 5G | 3.249 (31.808.611 habitantes) |
| Municípios com uma só operadora | 35 (141.630 habitantes) |
| Moradores cobertos no Brasil | 4G 93,74%; 5G 73,78% |
| Estação `1014473184` | TIM, Muriaé (MG) |
