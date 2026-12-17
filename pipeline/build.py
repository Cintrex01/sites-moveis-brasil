"""Transforma as fontes brutas nas tabelas sites.parquet, municipios.parquet e emissoes.parquet.

Definicao de site: operadora + local (coordenada arredondada em 5 casas, ~1 m).
Local fisico: a coordenada, independentemente da operadora.
"""
import json
from pathlib import Path

import duckdb

import mosaico
from geo import distances, load_polygons

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"
OUT_ABERTA = ROOT / "data" / "processed_aberta"

# bit de cada geracao em geracoes_mask: permite os filtros "contem", "apenas" e "exata"
BITS = {"2G": 1, "3G": 2, "4G": 4, "5G": 8}
# bit extra da mascara de cada ERB: indicio de RAN sharing. Vale quando alguma linha dela traz "Ran Sharing"
# no tipo de infraestrutura, ou quando o Mosaico a mostra licenciada junto com outra operadora de celular
BIT_RAN_SHARING = 16

# coordenada fora desta caixa (Brasil e ilhas oceanicas) e descartada
BBOX = {"lat_min": -34.0, "lat_max": 6.0, "lon_min": -74.5, "lon_max": -28.0}

# acima disso (em metros) o site e sinalizado como fora do municipio declarado
TOLERANCIA_MUNICIPIO_M = 500

# distancia (em graus, ~1 km) a partir da qual coordenadas da mesma estacao sao sinalizadas
LIMITE_DIVERGENCIA = 0.009

STATIONS_SQL = f"""
CREATE TABLE linhas AS
SELECT DISTINCT
    "Número Estação" AS estacao,
    CASE "Empresa Estação"
        WHEN 'UNIFIQUE TELECOMUNICACOES S/A' THEN 'UNIFIQUE'
        WHEN 'IEZ! TELECOM' THEN 'IEZ'
        ELSE "Empresa Estação"
    END AS operadora,
    round(try_cast("Latitude decimal" AS DOUBLE), 5) AS lat,
    round(try_cast("Longitude decimal" AS DOUBLE), 5) AS lon,
    "Geração" AS geracao,
    try_cast("Faixa Estação" AS INTEGER) AS faixa,
    "Tipo de Tecnologia 5G" AS tipo_5g,
    CASE lower(trim("ClassInfraFisica"))
        WHEN 'greenfield' THEN 'Greenfield'
        WHEN 'greenfild' THEN 'Greenfield'
        WHEN 'rooftop' THEN 'Rooftop'
        WHEN 'indoor' THEN 'Indoor'
        WHEN 'outdoor' THEN 'Outdoor'
        ELSE trim("ClassInfraFisica")
    END AS infra,
    try_strptime("Data Primeiro Licenciamento", '%d/%m/%Y')::DATE AS primeiro_lic,
    try_strptime("Data Licenciamento", '%d/%m/%Y')::DATE AS ultimo_lic,
    "EnderecoEstacao" AS logradouro,
    "EndNumero" AS numero,
    "EndBairro" AS bairro,
    "Código IBGE" AS codigo_ibge,
    "Código Nacional" AS ddd
FROM bruto;

-- o municipio so vem preenchido em parte das linhas: propaga o mais frequente por estacao
CREATE TABLE estacao_municipio AS
SELECT estacao,
       first(codigo_ibge ORDER BY n DESC, codigo_ibge) AS codigo_ibge,
       count(*) > 1 AS municipio_divergente
FROM (SELECT estacao, codigo_ibge, count(*) AS n FROM linhas
      WHERE codigo_ibge IS NOT NULL GROUP BY ALL)
GROUP BY estacao;

-- uma coordenada por estacao: a mais frequente
CREATE TABLE estacao_coordenada AS
SELECT estacao,
       first(lat ORDER BY n DESC, recente DESC NULLS LAST, lat, lon) AS lat,
       first(lon ORDER BY n DESC, recente DESC NULLS LAST, lat, lon) AS lon,
       greatest(max(lat) - min(lat), max(lon) - min(lon)) > {LIMITE_DIVERGENCIA} AS coord_divergente
FROM (SELECT estacao, lat, lon, count(*) AS n, max(ultimo_lic) AS recente FROM linhas
      WHERE lat BETWEEN {BBOX['lat_min']} AND {BBOX['lat_max']}
        AND lon BETWEEN {BBOX['lon_min']} AND {BBOX['lon_max']}
      GROUP BY ALL)
GROUP BY estacao;
"""

MUNICIPIOS_SQL = """
CREATE TABLE municipios AS
WITH base AS (
    SELECT id::VARCHAR AS codigo_ibge,
           nome AS municipio,
           "regiao-imediata"."regiao-intermediaria".UF.sigla AS uf,
           "regiao-imediata"."regiao-intermediaria".UF.nome AS uf_nome,
           "regiao-imediata"."regiao-intermediaria".UF.regiao.nome AS regiao,
           "regiao-imediata"."regiao-intermediaria".nome AS regiao_intermediaria,
           "regiao-imediata".nome AS regiao_imediata
    FROM ibge_municipios
),
ddd AS (
    SELECT codigo_ibge, first(ddd ORDER BY n DESC, ddd) AS ddd
    FROM (SELECT codigo_ibge, ddd, count(*) AS n FROM linhas
          WHERE codigo_ibge IS NOT NULL AND ddd IS NOT NULL GROUP BY ALL)
    GROUP BY codigo_ibge
)
SELECT base.*, ddd.ddd, p.populacao, p.ano_populacao,
       CASE WHEN p.populacao IS NOT NULL THEN
           row_number() OVER (ORDER BY p.populacao DESC NULLS LAST, codigo_ibge) END AS rank_pop,
       CASE WHEN p.populacao IS NOT NULL THEN
           row_number() OVER (PARTITION BY uf ORDER BY p.populacao DESC NULLS LAST, codigo_ibge)
       END AS rank_pop_uf
FROM base
LEFT JOIN ddd USING (codigo_ibge)
LEFT JOIN populacao p USING (codigo_ibge);
"""

SITES_SQL = """
CREATE TABLE estacoes AS
SELECT l.estacao,
       first(l.operadora ORDER BY l.operadora) AS operadora,
       any_value(c.lat) AS lat,
       any_value(c.lon) AS lon,
       any_value(m.codigo_ibge) AS codigo_ibge,
       any_value(c.coord_divergente) AS coord_divergente,
       coalesce(any_value(m.municipio_divergente), false) AS municipio_divergente
FROM linhas l
JOIN estacao_coordenada c USING (estacao)
LEFT JOIN estacao_municipio m USING (estacao)
GROUP BY l.estacao;

-- municipio do site: o de mais estacoes; no empate, o menor codigo (mode() variava entre execucoes)
CREATE TABLE site_municipio AS
SELECT operadora, lat, lon, first(codigo_ibge ORDER BY n DESC, codigo_ibge) AS codigo_ibge
FROM (SELECT operadora, lat, lon, codigo_ibge, count(*) AS n FROM estacoes
      WHERE codigo_ibge IS NOT NULL GROUP BY ALL)
GROUP BY operadora, lat, lon;

CREATE TABLE site_base AS
SELECT operadora, lat, lon,
       list(estacao ORDER BY estacao) AS estacoes,
       count(*)::INTEGER AS n_estacoes,
       any_value(s.codigo_ibge) AS codigo_ibge,
       bool_or(coord_divergente) AS coord_divergente,
       bool_or(municipio_divergente) OR count(DISTINCT e.codigo_ibge) > 1 AS municipio_divergente
FROM estacoes e
LEFT JOIN site_municipio s USING (operadora, lat, lon)
GROUP BY operadora, lat, lon;

-- atributos de todas as linhas das estacoes do site
CREATE TABLE site_atributos AS
SELECT e.operadora, e.lat, e.lon,
       coalesce(bool_or(l.geracao = '2G'), false) AS tem_2g,
       coalesce(bool_or(l.geracao = '3G'), false) AS tem_3g,
       coalesce(bool_or(l.geracao = '4G'), false) AS tem_4g,
       coalesce(bool_or(l.geracao = '5G'), false) AS tem_5g,
       coalesce(list_sort(list(DISTINCT l.faixa) FILTER (l.faixa IS NOT NULL)), []) AS faixas_mhz,
       coalesce(list_sort(list(DISTINCT l.geracao || ':' || l.faixa)
           FILTER (l.geracao IS NOT NULL AND l.faixa IS NOT NULL)), []) AS geracao_faixa,
       coalesce(list_sort(list(DISTINCT l.tipo_5g) FILTER (l.tipo_5g IS NOT NULL)), []) AS tipos_5g,
       coalesce(list_sort(list(DISTINCT l.infra) FILTER (l.infra IS NOT NULL)), []) AS infraestrutura,
       min(l.primeiro_lic) AS primeiro_licenciamento,
       max(l.ultimo_lic) AS ultimo_licenciamento,
       min(concat_ws(', ', l.logradouro, l.numero, l.bairro)) AS endereco
FROM estacoes e
JOIN linhas l USING (estacao)
GROUP BY e.operadora, e.lat, e.lon;
"""


# uma linha por combinacao distinta de frequencia e largura de banda em cada site. A largura vem dos
# quatro primeiros caracteres da designacao de emissao: a letra da unidade ocupa o lugar da virgula
# (10M0 = 10,0 MHz; 200K = 200 kHz)
EMISSOES_SQL = """
-- le o texto antes de converter: convertendo direto na leitura, o DuckDB tenta tipar a coluna do CSV
-- e para nos textos invalidos do arquivo ("nan", "#N/A")
CREATE TABLE emissao_texto AS
SELECT DISTINCT "Número Estação" AS estacao, "Geração" AS geracao, "FreqTxMHz" AS tx,
       "FreqRxMHz" AS rx, left("Designação Emissão", 4) AS designacao
FROM bruto;

CREATE TABLE emissoes AS
WITH linha AS (
    SELECT estacao, geracao,
           -- "nan" viraria um numero invalido, que nao existe em JSON
           CASE WHEN isfinite(try_cast(tx AS DOUBLE)) THEN round(try_cast(tx AS DOUBLE), 4) END AS tx_mhz,
           CASE WHEN isfinite(try_cast(rx AS DOUBLE)) THEN round(try_cast(rx AS DOUBLE), 4) END AS rx_mhz,
           regexp_extract(designacao, '^([0-9]+)([HKMG])([0-9]*)$', ['inteiro', 'unidade', 'fracao']) AS d
    FROM emissao_texto
)
SELECT DISTINCT s.site_id, l.geracao, l.tx_mhz, l.rx_mhz,
       round(try_cast(concat(l.d.inteiro, '.', coalesce(nullif(l.d.fracao, ''), '0')) AS DOUBLE)
             * CASE l.d.unidade WHEN 'H' THEN 0.000001 WHEN 'K' THEN 0.001
                                WHEN 'M' THEN 1 WHEN 'G' THEN 1000 END, 6)::DOUBLE AS largura_mhz
FROM linha l
JOIN estacoes e USING (estacao)
JOIN sites s ON s.operadora = e.operadora AND s.lat = e.lat AND s.lon = e.lon;
"""


# tecnologias de cada ERB (estacao): o filtro de tecnologia vale para cada ERB, nao para a uniao do site
ESTACAO_MASCARA_SQL = f"""
CREATE TABLE estacao_mascara AS
SELECT e.estacao, s.site_id,
       ({" + ".join(f"max(CASE WHEN l.geracao = '{g}' THEN {bit} ELSE 0 END)" for g, bit in BITS.items())}
       + max(CASE WHEN l.infra = 'Ran Sharing' OR mo.parceira IS NOT NULL OR coalesce(mo.ran_declarado, false)
                  THEN {BIT_RAN_SHARING} ELSE 0 END)
       )::UTINYINT AS mascara
FROM estacoes e
JOIN linhas l USING (estacao)
JOIN sites s ON s.operadora = e.operadora AND s.lat = e.lat AND s.lon = e.lon
LEFT JOIN mosaico_erb mo ON mo.estacao = e.estacao
GROUP BY e.estacao, s.site_id;
"""

# uma linha por ERB com o que o Mosaico acrescenta (vazio nas ERBs que ele nao traz)
ERBS_SQL = """
CREATE TABLE erbs AS
WITH ran AS (SELECT estacao, bool_or(infra = 'Ran Sharing') AS declarado FROM linhas GROUP BY estacao)
SELECT m.estacao, m.site_id, e.operadora,
       mo.estacao IS NOT NULL AS no_mosaico,
       mo.altura_max, mo.altura_min, mo.azimutes, mo.potencia_max_w, mo.ganho_max,
       mo.compartilhamento, mo.parceira,
       coalesce(ran.declarado, false) OR coalesce(mo.ran_declarado, false) AS ran_declarado,
       mo.parceira IS NOT NULL AS ran_licenciada_em_conjunto,
       coalesce(ran.declarado, false) OR coalesce(mo.ran_declarado, false) OR mo.parceira IS NOT NULL AS ran_indicio,
       mo.ultimo_licenciamento AS ultimo_licenciamento_mosaico
FROM estacao_mascara m
JOIN estacoes e USING (estacao)
LEFT JOIN ran USING (estacao)
LEFT JOIN mosaico_erb mo USING (estacao);
"""


def _final_sites_sql():
    mask = " + ".join(f"CASE WHEN a.tem_{g.lower()} THEN {bit} ELSE 0 END" for g, bit in BITS.items())
    label = ", ".join(f"CASE WHEN a.tem_{g.lower()} THEN '{g}' END" for g in BITS)
    return f"""
    CREATE TABLE sites AS
    SELECT md5(concat_ws('|', b.operadora, b.lat, b.lon))[:16] AS site_id,
           md5(concat_ws('|', b.lat, b.lon))[:16] AS local_id,
           b.operadora,
           b.lat, b.lon,
           b.codigo_ibge, m.municipio, m.uf, m.regiao, m.ddd, m.populacao, m.rank_pop, m.rank_pop_uf,
           a.tem_2g, a.tem_3g, a.tem_4g, a.tem_5g,
           ({mask})::UTINYINT AS geracoes_mask,
           concat_ws('+', {label}) AS geracoes,
           a.faixas_mhz, a.geracao_faixa, a.tipos_5g, a.infraestrutura,
           a.primeiro_licenciamento, a.ultimo_licenciamento, a.endereco,
           b.estacoes, b.n_estacoes,
           count(*) OVER (PARTITION BY b.lat, b.lon)::INTEGER AS operadoras_no_local,
           b.coord_divergente, b.municipio_divergente
    FROM site_base b
    JOIN site_atributos a USING (operadora, lat, lon)
    LEFT JOIN municipios m USING (codigo_ibge)
    ORDER BY m.uf, b.codigo_ibge, b.operadora, b.lat, b.lon;
    """


def _load_population(con, path):
    series = json.loads(Path(path).read_text(encoding="utf-8"))[0]["resultados"][0]["series"]
    rows = []
    for item in series:
        (year, value), = item["serie"].items()
        # o IBGE usa "-", "..." etc. para valores ausentes
        rows.append((item["localidade"]["id"], int(value) if value.isdigit() else None, int(year)))
    con.execute("CREATE TABLE populacao (codigo_ibge VARCHAR, populacao BIGINT, ano_populacao INTEGER)")
    con.executemany("INSERT INTO populacao VALUES (?, ?, ?)", rows)


def _check_municipality(con, mesh):
    """Acrescenta a distancia ate o municipio declarado; fica nula sem a malha."""
    con.execute("ALTER TABLE sites ADD COLUMN metros_fora_municipio INTEGER")
    con.execute("ALTER TABLE sites ADD COLUMN fora_do_municipio BOOLEAN")
    if not mesh.exists():
        return
    rows = con.execute("SELECT site_id, codigo_ibge, lat, lon FROM sites").fetchall()
    con.execute("CREATE TABLE distancia (site_id VARCHAR, metros INTEGER)")
    found = [(s, round(m)) for s, m in distances(rows, load_polygons(mesh)) if m is not None]
    # insercao em bloco via JSON: executemany seria lento para 100 mil linhas
    payload = json.dumps([{"site_id": s, "metros": m} for s, m in found])
    con.execute("INSERT INTO distancia SELECT r.site_id, r.metros FROM (SELECT unnest(from_json(?, "
                "'[{\"site_id\":\"VARCHAR\",\"metros\":\"INTEGER\"}]')) AS r)", [payload])
    con.execute(f"""
        UPDATE sites SET metros_fora_municipio = d.metros,
                         fora_do_municipio = d.metros > {TOLERANCIA_MUNICIPIO_M}
        FROM distancia d WHERE d.site_id = sites.site_id""")


def _dicts(con, sql):
    cursor = con.execute(sql)
    names = [d[0] for d in cursor.description]
    return [dict(zip(names, row)) for row in cursor.fetchall()]


def _quality_report(con, mosaico_linhas=0):
    def one(sql):
        return con.execute(sql).fetchone()[0]

    mosaico_dados = {}
    if mosaico_linhas:
        mosaico_dados = {
            "mosaico_linhas": mosaico_linhas,
            "mosaico_erbs": one("SELECT count(*) FROM mosaico_erb"),
            "erbs_com_dados_do_mosaico": one("SELECT count(*) FROM erbs WHERE no_mosaico"),
            "erbs_so_no_mosaico": one(
                "SELECT count(DISTINCT \"Número Estação\") FROM mosaico_novas"),
            "erbs_so_na_base_aberta": one("SELECT count(*) FROM erbs WHERE NOT no_mosaico"),
            "erbs_com_altura": one("SELECT count(*) FROM erbs WHERE altura_max IS NOT NULL"),
            "erbs_infra_compartilhada": one("SELECT count(*) FROM erbs WHERE compartilhamento = 'sim'"),
            "erbs_ran_licenciada_em_conjunto": one("SELECT count(*) FROM erbs WHERE ran_licenciada_em_conjunto"),
        }
    return {
        **mosaico_dados,
        "erbs_ran_declarado": one("SELECT count(*) FROM erbs WHERE ran_declarado"),
        "erbs_ran_indicio": one("SELECT count(*) FROM erbs WHERE ran_indicio"),
        "linhas_brutas": one("SELECT count(*) FROM bruto_aberto"),
        "estacoes": one("SELECT count(DISTINCT estacao) FROM linhas"),
        "estacoes_com_mascara": one("SELECT count(*) FROM estacao_mascara"),
        "estacoes_sem_coordenada_valida": one(
            "SELECT count(DISTINCT estacao) FROM linhas "
            "WHERE estacao NOT IN (SELECT estacao FROM estacao_coordenada)"),
        "sites": one("SELECT count(*) FROM sites"),
        "locais_fisicos": one("SELECT count(DISTINCT local_id) FROM sites"),
        "locais_compartilhados": one(
            "SELECT count(DISTINCT local_id) FROM sites WHERE operadoras_no_local > 1"),
        "sites_sem_municipio": one("SELECT count(*) FROM sites WHERE municipio IS NULL"),
        "sites_sem_geracao": one("SELECT count(*) FROM sites WHERE geracoes_mask = 0"),
        "sites_sem_infraestrutura": one("SELECT count(*) FROM sites WHERE len(infraestrutura) = 0"),
        "sites_coordenada_divergente": one("SELECT count(*) FROM sites WHERE coord_divergente"),
        "sites_municipio_divergente": one("SELECT count(*) FROM sites WHERE municipio_divergente"),
        "sites_fora_do_municipio": one("SELECT count(*) FROM sites WHERE fora_do_municipio"),
        "sites_sem_conferencia_municipio": one(
            "SELECT count(*) FROM sites WHERE fora_do_municipio IS NULL"),
        "municipios_ibge": one("SELECT count(*) FROM municipios"),
        "municipios_sem_populacao": one("SELECT count(*) FROM municipios WHERE populacao IS NULL"),
        "municipios_sem_site": one(
            "SELECT count(*) FROM municipios ANTI JOIN sites USING (codigo_ibge)"),
        "por_operadora": _dicts(con, """
            SELECT operadora, sum(n_estacoes)::BIGINT AS estacoes, count(*) AS sites,
                   count(*) FILTER (tem_5g) AS sites_5g,
                   count(DISTINCT codigo_ibge) AS municipios
            FROM sites GROUP BY operadora ORDER BY sites DESC, operadora"""),
        "por_combinacao": _dicts(con, """
            SELECT geracoes, count(*) AS sites FROM sites
            GROUP BY geracoes ORDER BY sites DESC, geracoes"""),
    }


def _validate(report, min_stations, max_missing):
    problems = []
    if report["estacoes"] < min_stations:
        problems.append(f"apenas {report['estacoes']} estacoes (minimo {min_stations})")
    if report["sites_sem_municipio"] > max_missing * report["sites"]:
        problems.append(f"{report['sites_sem_municipio']} sites sem municipio")
    if report["estacoes_sem_coordenada_valida"] > max_missing * report["estacoes"]:
        problems.append(f"{report['estacoes_sem_coordenada_valida']} estacoes sem coordenada")
    if report["municipios_sem_populacao"] > max_missing * report["municipios_ibge"]:
        problems.append(f"{report['municipios_sem_populacao']} municipios sem populacao")
    com_ponto = report["estacoes"] - report["estacoes_sem_coordenada_valida"]
    if report["estacoes_com_mascara"] != com_ponto:
        problems.append(f"{report['estacoes_com_mascara']} ERBs com tecnologia, de {com_ponto} com ponto")
    if problems:
        raise ValueError("validacao falhou: " + "; ".join(problems))


def build(raw=RAW, out=OUT, min_stations=50_000, max_missing=0.01, usar_mosaico=True):
    raw, out = Path(raw), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    csv_path = (raw / "Estacoes_SMP.csv").as_posix().replace("'", "''")
    con.execute(
        f"CREATE VIEW bruto_aberto AS SELECT * FROM read_csv('{csv_path}', "
        "delim=';', header=true, quote='\"', all_varchar=true)")
    ibge_path = (raw / "municipios.json").as_posix().replace("'", "''")
    # sample_size=-1: o esquema e inferido lendo todos os municipios
    con.execute(
        f"CREATE TABLE ibge_municipios AS SELECT * FROM read_json('{ibge_path}', "
        "format='array', sample_size=-1)")
    _load_population(con, raw / "populacao.json")

    mosaico_linhas = mosaico.carregar(con, raw / "mosaico" if usar_mosaico else None)
    con.execute(STATIONS_SQL)
    con.execute(MUNICIPIOS_SQL)
    con.execute(SITES_SQL)
    con.execute(_final_sites_sql())
    con.execute(EMISSOES_SQL)
    con.execute(ESTACAO_MASCARA_SQL)
    con.execute(ERBS_SQL)
    con.execute("CREATE TABLE setores AS SELECT s.* FROM mosaico_setor s "
                "WHERE s.estacao IN (SELECT estacao FROM estacoes)")
    _check_municipality(con, raw / "malha_conferencia.geojson")

    report = _quality_report(con, mosaico_linhas)
    manifest = raw / "manifest.json"
    if manifest.exists():
        report["fonte_anatel"] = json.loads(manifest.read_text()).get("anatel")
    _validate(report, min_stations, max_missing)

    # grava em arquivo temporario para nao deixar saida pela metade
    for table, order in (("sites", "uf, codigo_ibge, operadora, lat, lon"), ("municipios", "codigo_ibge"),
                         ("emissoes", "site_id, geracao, tx_mhz, rx_mhz, largura_mhz"),
                         ("estacao_mascara", "site_id, estacao"), ("erbs", "site_id, estacao"),
                         ("setores", "estacao, azimute")):
        partial = out / f"{table}.parquet.part"
        target = partial.as_posix().replace("'", "''")
        con.execute(f"COPY (SELECT * FROM {table} ORDER BY {order}) TO '{target}' "
                    "(FORMAT parquet, COMPRESSION zstd)")
        partial.replace(out / ("estacoes.parquet" if table == "estacao_mascara" else f"{table}.parquet"))
    (out / "qualidade.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False, default=str), encoding="utf-8")
    con.close()
    return report


if __name__ == "__main__":
    import sys

    # --sem-mosaico: so o arquivo aberto, em data/processed_aberta (versao comparativa do mapa)
    if "--sem-mosaico" in sys.argv:
        print(json.dumps(build(out=OUT_ABERTA, usar_mosaico=False), indent=2, ensure_ascii=False, default=str))
    else:
        print(json.dumps(build(), indent=2, ensure_ascii=False, default=str))
