"""Converte data/processed em arquivos leves para a aplicacao web (web/public/data)."""
import functools
import hashlib
import json
import shutil
from pathlib import Path

import duckdb

import blocos
import setores_tiles
from cobertura import TECHNOLOGIES

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
PROCESSED_ABERTA = ROOT / "data" / "processed_aberta"
WEB = ROOT / "web" / "public" / "data"

# a posicao do site nas listas e a mesma em sites.json e nos arquivos de detalhe
SITE_ORDER = "uf, codigo_ibge, operadora, lat, lon, site_id"

# sites por arquivo de detalhe: ao clicar, o navegador baixa so o bloco do site
BLOCO_DETALHES = 500


def _write(path, data):
    # allow_nan=False: NaN nao existe em JSON e o navegador recusaria o arquivo inteiro
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False),
                    encoding="utf-8")


def _erb_detalhe(linha, setores=None):
    """O que o Mosaico acrescenta a uma ERB. Chaves curtas e sem nulos: sao mais de 114 mil ERBs."""
    detalhe = {}
    if linha["no_mosaico"]:
        detalhe["mos"] = 1
    if linha["altura_max"] is not None:
        detalhe["alt"] = [round(linha["altura_min"], 1), round(linha["altura_max"], 1)]
    if setores:
        # [azimute, abertura do feixe, ["4G:2370", ...]] de cada setor
        detalhe["set"] = setores
    elif linha["azimutes"]:
        detalhe["az"] = linha["azimutes"]
    if linha["potencia_max_w"] is not None:
        detalhe["pot"] = round(linha["potencia_max_w"], 1)
    if linha["compartilhamento"]:
        detalhe["comp"] = linha["compartilhamento"]
    if linha["ran_declarado"]:
        detalhe["ran"] = 1
    if linha["parceira"]:
        detalhe["parceira"] = linha["parceira"]
    return detalhe


def _exportar_setores(con, processed, out, sites, operator_index, municipalities, municipality_index, erb_mask):
    """Cunhas de direcao (so na versao com o Mosaico). Devolve a versao do arquivo ou None."""
    path = processed / "setores.parquet"
    destino = out / "setores.pmtiles"
    destino.unlink(missing_ok=True)
    if not path.exists():
        return None
    site_da_erb = {}
    for site in sites:
        for estacao in site["estacoes"]:
            site_da_erb[estacao] = site
    itens = []
    for estacao, azimute, abertura, altura in con.execute(
            f"SELECT estacao, azimute, abertura, altura FROM '{path.as_posix()}' ORDER BY estacao, azimute").fetchall():
        site = site_da_erb.get(estacao)
        if site is None:
            continue
        municipio = municipalities[municipality_index[site["codigo_ibge"]]]
        itens.append({
            "lat": site["lat"], "lon": site["lon"], "azimute": azimute, "abertura": abertura,
            "op": operator_index[site["operadora"]], "ms": 1 << erb_mask[estacao],
            "mun": municipio["codigo"], "uf": municipio["uf"], "regiao": municipio["regiao"],
            "rank": municipio["rank"], "rankUf": municipio["rankUf"],
            "alt": altura if altura is not None else 0,
        })
    if not itens:
        return None
    setores_tiles.escrever(itens, destino)
    return hashlib.sha1(destino.read_bytes()).hexdigest()[:12]


def export_coverage(con, processed, out, city_codes):
    """Matrizes [tecnologia][operadora][municipio], na ordem de municipios.json.

    Percentuais viram inteiros de 0 a 10000; municipio sem dado fica nulo.
    """
    path = (processed / "cobertura.parquet").as_posix().replace("'", "''")
    rows = con.execute(
        "SELECT codigo_ibge, operadora, tecnologia, periodo, moradores_cobertos, area_coberta, "
        f"moradores, area_km2 FROM '{path}'").fetchall()
    operators = sorted({r[1] for r in rows})
    technologies = [t for t in TECHNOLOGIES if any(r[2] == t for r in rows)]
    city = {code: i for i, code in enumerate(city_codes)}

    def empty():
        return [[[None] * len(city_codes) for _ in operators] for _ in technologies]

    people, area = empty(), empty()
    residents, size = [None] * len(city_codes), [None] * len(city_codes)
    for code, operator, tech, _, covered_people, covered_area, total_people, km2 in rows:
        m, t, o = city[code], technologies.index(tech), operators.index(operator)
        people[t][o][m] = round(covered_people * 10_000)
        area[t][o][m] = round(covered_area * 10_000)
        residents[m], size[m] = total_people, km2
    _write(out / "cobertura.json", {
        "periodo": rows[0][3], "operadoras": operators, "tecnologias": technologies,
        "moradores": residents, "areaKm2": size, "pessoas": people, "area": area,
    })


def export_detailed_mesh(raw, out, uf_of_city):
    """Um arquivo de contornos detalhados por UF, carregado so quando a UF e selecionada."""
    features = json.loads((raw / "malha_detalhada.geojson").read_text(encoding="utf-8"))["features"]
    by_uf = {}
    for feature in features:
        uf = uf_of_city.get(feature["properties"]["codarea"])
        if uf:
            by_uf.setdefault(uf, []).append(feature)
    (out / "malha_uf").mkdir(parents=True, exist_ok=True)
    for uf, items in by_uf.items():
        _write(out / "malha_uf" / f"{uf}.json", {"type": "FeatureCollection", "features": items})


def export(processed=PROCESSED, raw=RAW, out=WEB):
    processed, raw, out = Path(processed), Path(raw), Path(out)
    # recria a pasta para nao deixar arquivos de uma exportacao anterior
    shutil.rmtree(out / "detalhes", ignore_errors=True)
    (out / "detalhes").mkdir(parents=True)
    con = duckdb.connect()

    def rows(sql):
        cursor = con.execute(sql)
        names = [d[0] for d in cursor.description]
        return [dict(zip(names, row)) for row in cursor.fetchall()]

    for table in ("sites", "municipios", "emissoes", "estacoes", "erbs"):
        path = (processed / f"{table}.parquet").as_posix().replace("'", "''")
        con.execute(f"CREATE VIEW {table} AS SELECT * FROM '{path}'")

    municipalities = rows("""
        SELECT codigo_ibge AS codigo, municipio AS nome, uf, regiao,
               populacao, rank_pop AS rank, rank_pop_uf AS "rankUf"
        FROM municipios ORDER BY codigo_ibge""")
    municipality_index = {m["codigo"]: i for i, m in enumerate(municipalities)}
    operators = [r["operadora"] for r in rows(
        "SELECT operadora FROM sites GROUP BY operadora ORDER BY count(*) DESC, operadora")]
    operator_index = {name: i for i, name in enumerate(operators)}

    sites = rows(f"SELECT * FROM sites WHERE municipio IS NOT NULL ORDER BY {SITE_ORDER}")
    local_index = {}
    # n = ERBs do ponto; erbMask = tecnologias de cada ERB (bits 1 a 8) e Ran Sharing (bit 16), em fila, na ordem de sites e de estacoes.json;
    # ms = quais combinacoes de tecnologia existem entre as ERBs do ponto (bit m: alguma ERB com mascara m, de 0 a 31)
    columns = {k: [] for k in ("lat", "lon", "op", "mask", "mun", "local", "n", "ms")}
    columns["erbMask"] = []
    erb_mask = dict(con.execute("SELECT estacao, mascara FROM estacoes").fetchall())
    setores_da_erb = {}
    if (processed / "setores.parquet").exists():
        for estacao, azimute, abertura, tecnologias in con.execute(
                f"SELECT estacao, azimute, abertura, tecnologias FROM '{(processed / 'setores.parquet').as_posix()}' "
                "ORDER BY estacao, azimute").fetchall():
            setores_da_erb.setdefault(estacao, []).append([azimute, abertura, tecnologias])
    erb_info = {r["estacao"]: _erb_detalhe(r, setores_da_erb.get(r["estacao"])) for r in rows(
        "SELECT estacao, no_mosaico, altura_min, altura_max, azimutes, potencia_max_w, compartilhamento, "
        "ran_declarado, parceira FROM erbs")}
    emissions = {}
    for site_id, *emission in con.execute(
            "SELECT site_id, geracao, tx_mhz, rx_mhz, largura_mhz FROM emissoes "
            "ORDER BY site_id, geracao, tx_mhz, rx_mhz, largura_mhz").fetchall():
        emissions.setdefault(site_id, []).append(emission)
    details, points = [], []
    for site in sites:
        columns["lat"].append(site["lat"])
        columns["lon"].append(site["lon"])
        columns["op"].append(operator_index[site["operadora"]])
        columns["mask"].append(site["geracoes_mask"])
        columns["mun"].append(municipality_index[site["codigo_ibge"]])
        columns["local"].append(local_index.setdefault(site["local_id"], len(local_index)))
        masks = [erb_mask[e] for e in site["estacoes"]]
        columns["n"].append(len(masks))
        columns["erbMask"].extend(masks)
        columns["ms"].append(sum(1 << m for m in set(masks)))
        if functools.reduce(lambda a, b: a | b, masks) & 15 != site["geracoes_mask"]:
            raise ValueError(f"tecnologias das ERBs nao fecham com o ponto {site['site_id']}")
        municipality = municipalities[columns["mun"][-1]]
        points.append({
            "lat": site["lat"], "lon": site["lon"], "local": columns["local"][-1],
            "op": columns["op"][-1], "ms": columns["ms"][-1], "mun": municipality["codigo"],
            "uf": municipality["uf"], "regiao": municipality["regiao"],
            "rank": municipality["rank"], "rankUf": municipality["rankUf"],
        })
        details.append({
            "estacoes": site["estacoes"],
            # na ordem de "estacoes": altura, azimutes, compartilhamento e RAN sharing de cada ERB
            "erbs": [erb_info[e] for e in site["estacoes"]],
            "faixas": site["geracao_faixa"],
            "emissoes": emissions.get(site["site_id"], []),
            "tipos5g": site["tipos_5g"],
            "infra": site["infraestrutura"],
            "primeiro": str(site["primeiro_licenciamento"] or ""),
            "ultimo": str(site["ultimo_licenciamento"] or ""),
            "endereco": site["endereco"],
            "coordDivergente": site["coord_divergente"],
            "foraMunicipio": site["metros_fora_municipio"] if site["fora_do_municipio"] else 0,
        })

    # a cobertura e igual nas duas versoes e fica so em data/processed
    cobertura = processed if (processed / "cobertura.parquet").exists() else PROCESSED
    export_coverage(con, cobertura, out, [m["codigo"] for m in municipalities])
    export_detailed_mesh(raw, out, {m["codigo"]: m["uf"] for m in municipalities})
    _write(out / "sites.json", columns)
    # estacoes de cada site, baixadas so quando alguem busca por numero
    _write(out / "estacoes.json", [site["estacoes"] for site in sites])
    _write(out / "municipios.json", municipalities)
    for start in range(0, len(details), BLOCO_DETALHES):
        _write(out / "detalhes" / f"{start // BLOCO_DETALHES}.json", details[start:start + BLOCO_DETALHES])

    tiles = out / "sites.pmtiles"
    blocos.escrever(points, tiles)

    versao_setores = _exportar_setores(con, processed, out, sites, operator_index, municipalities,
                                       municipality_index, erb_mask)

    manifest_path = raw / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
    # contagens do build, exibidas na aba "Sobre os dados"
    quality = json.loads((processed / "qualidade.json").read_text(encoding="utf-8"))
    meta = {
        "qualidade": {k: v for k, v in quality.items() if isinstance(v, int)},
        "operadoras": operators,
        "blocoDetalhes": BLOCO_DETALHES,
        # muda quando o conteudo muda, para o navegador nao misturar pedacos de versoes diferentes
        "versaoDosSetores": versao_setores,
        "alturaPorOperadora": rows("""
            SELECT operadora, count(altura_max)::INTEGER AS erbs,
                   round(median(altura_max), 1) AS mediana, round(quantile_cont(altura_max, 0.1), 1) AS p10,
                   round(quantile_cont(altura_max, 0.9), 1) AS p90
            FROM erbs WHERE altura_max IS NOT NULL GROUP BY operadora ORDER BY erbs DESC"""),
        "versaoDosPontos": hashlib.sha1(tiles.read_bytes()).hexdigest()[:12],
        "totalSites": len(sites),
        "totalErbs": len(columns["erbMask"]),
        "temMosaico": quality.get("mosaico_linhas", 0) > 0,
        # data do licenciamento mais recente na base: mostra a defasagem real, diferente do carimbo do arquivo
        "ultimoLicenciamento": str(rows("SELECT max(ultimo_licenciamento) AS d FROM sites")[0]["d"] or ""),
        "atualizacaoAnatel": manifest.get("anatel", {}).get("Last-Modified"),
        "anoPopulacao": rows("SELECT max(ano_populacao) AS ano FROM municipios")[0]["ano"],
    }
    _write(out / "meta.json", meta)
    for name in ("malha_ufs.geojson", "malha_municipios.geojson"):
        shutil.copyfile(raw / name, out / name)
    con.close()
    return meta


if __name__ == "__main__":
    import sys

    # --sem-mosaico: exporta a versao so com o arquivo aberto (gerada por build.py --sem-mosaico)
    origem = PROCESSED_ABERTA if "--sem-mosaico" in sys.argv else PROCESSED
    print(json.dumps(export(processed=origem), indent=2, ensure_ascii=False))
