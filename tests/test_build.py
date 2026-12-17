import csv
import json
import sys
from pathlib import Path

import duckdb
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from build import build  # noqa: E402

COLUMNS = [
    "Número Estação", "Empresa Estação", "Latitude decimal", "Longitude decimal", "Geração",
    "Faixa Estação", "Tipo de Tecnologia 5G", "ClassInfraFisica", "Data Primeiro Licenciamento",
    "Data Licenciamento", "EnderecoEstacao", "EndNumero", "EndBairro", "Código IBGE",
    "Código Nacional", "FreqTxMHz", "FreqRxMHz", "Designação Emissão",
]


def line(station, operator="VIVO", lat="-23.5", lon="-46.6", gen="4G", band="1800", infra="",
         first="01/02/2015", ibge="", ddd="", tx="1830", rx="1735", emission="10M0G7W"):
    return [station, operator, lat, lon, gen, band, "", infra, first, "01/03/2024",
            "RUA A", "1", "CENTRO", ibge, ddd, tx, rx, emission]


def city(code, name):
    uf = {"sigla": "SP", "nome": "São Paulo", "regiao": {"nome": "Sudeste"}}
    return {"id": code, "nome": name,
            "regiao-imediata": {"nome": name, "regiao-intermediaria": {"nome": name, "UF": uf}}}


def write_raw(path, lines):
    with (path / "Estacoes_SMP.csv").open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f, delimiter=";")
        writer.writerow(COLUMNS)
        writer.writerows(lines)
    (path / "municipios.json").write_text(
        json.dumps([city(3550308, "São Paulo"), city(3509502, "Campinas"), city(3500105, "Adamantina")]),
        encoding="utf-8")
    series = [{"localidade": {"id": code}, "serie": {"2026": pop}}
              for code, pop in (("3550308", "11000000"), ("3509502", "1100000"), ("3500105", "35000"))]
    (path / "populacao.json").write_text(json.dumps([{"resultados": [{"series": series}]}]))


@pytest.fixture
def result(tmp_path):
    write_raw(tmp_path, [
        # estacao 1: linha duplicada, municipio so em uma linha
        line("1", ibge="3550308", ddd="11", infra="Greenfild"),
        line("1", ibge="3550308", ddd="11", infra="Greenfild"),
        line("1", gen="5G", band="3500", first="05/06/2023"),
        # estacao 2: mesma operadora e local da 1 -> mesmo site
        line("2", gen="2G", band="900", ibge="3550308"),
        # estacao 3: outra operadora no mesmo local -> outro site, mesmo local fisico
        line("3", operator="TIM", ibge="3550308", infra="Ran Sharing"),
        # estacao 4: duas coordenadas, vence a mais frequente
        line("4", lat="-22.9", lon="-47.0", ibge="3509502"),
        line("4", lat="-22.9", lon="-47.0", gen="3G", ibge="3509502"),
        line("4", lat="-21.0", lon="-47.0", ibge="3509502"),
        # estacao 5: coordenada fora do Brasil
        line("5", lat="0", lon="0", ibge="3509502"),
    ])
    report = build(tmp_path, tmp_path / "out", min_stations=1, max_missing=0.5)
    con = duckdb.connect()
    for table in ("sites", "municipios", "estacoes"):
        path = (tmp_path / "out" / f"{table}.parquet").as_posix()
        con.execute(f"CREATE VIEW {table} AS SELECT * FROM '{path}'")
    return report, con


def test_site_is_operator_plus_location(result):
    report, con = result
    assert report["sites"] == 3
    assert report["locais_fisicos"] == 2
    assert report["locais_compartilhados"] == 1
    row = con.execute(
        "SELECT estacoes, geracoes, geracoes_mask, operadoras_no_local, faixas_mhz, infraestrutura "
        "FROM sites WHERE operadora = 'VIVO' AND codigo_ibge = '3550308'").fetchone()
    assert row == (["1", "2"], "2G+4G+5G", 13, 2, [900, 1800, 3500], ["Greenfield"])


def test_station_uses_most_frequent_coordinate_and_flags_divergence(result):
    _, con = result
    assert con.execute(
        "SELECT lat, lon, coord_divergente, geracoes FROM sites WHERE codigo_ibge = '3509502'"
    ).fetchall() == [(-22.9, -47.0, True, "3G+4G")]


def test_invalid_coordinate_is_counted_not_published(result):
    report, _ = result
    assert report["estacoes"] == 5
    assert report["estacoes_sem_coordenada_valida"] == 1


def test_each_erb_keeps_its_own_technologies(result):
    _, con = result
    # a ERB 5 ficou sem coordenada valida: nao vira ponto
    assert con.execute("SELECT estacao, mascara FROM estacoes ORDER BY estacao").fetchall() == [
        ("1", 12), ("2", 1), ("3", 20), ("4", 6)]
    # a ERB 3 e marcada como Ran Sharing (bit 16) alem da tecnologia 4G (bit 4)
    # o ponto tem a uniao das tecnologias das suas ERBs (1 e 2 no mesmo ponto: 12 | 1)
    assert con.execute(
        "SELECT geracoes_mask FROM sites WHERE operadora = 'VIVO' AND codigo_ibge = '3550308'"
    ).fetchone()[0] == 13


def test_technology_filter_modes(result):
    _, con = result

    def count(where):
        return con.execute(f"SELECT count(*) FROM sites WHERE {where}").fetchone()[0]

    assert count("geracoes_mask & 4 <> 0") == 3   # contem 4G
    assert count("geracoes_mask = 4") == 1        # apenas 4G
    assert count("geracoes_mask = 6") == 1        # exatamente 3G+4G
    assert count("geracoes_mask & 8 = 0") == 2    # sem 5G


def test_population_ranking_and_cities_without_sites(result):
    report, con = result
    assert con.execute("SELECT municipio, rank_pop, ddd FROM municipios ORDER BY rank_pop").fetchall() == [
        ("São Paulo", 1, "11"), ("Campinas", 2, None), ("Adamantina", 3, None)]
    assert report["municipios_sem_site"] == 1


def test_bandwidth_comes_from_emission_designation(tmp_path):
    write_raw(tmp_path, [
        line("1", ibge="3550308", tx="788", rx="733", emission="10M0G7W"),
        line("1", ibge="3550308", tx="788", rx="733", emission="10M0D7W"),  # mesma largura
        line("1", gen="2G", tx="945.2", rx="900.2", emission="200KG7W"),
        line("1", gen="3G", tx="2112.5", rx="1922.5", emission="2M50G7W"),
        line("1", gen="5G", tx="3550", rx="3550", emission="100MG7W"),
        line("1", gen="4G", tx="2630", rx="", emission=""),
        line("1", gen="3G", tx="2140", rx="nan", emission="5M00G7W"),
        line("1", gen="3G", tx="2150", rx="#N/A", emission="5M00G7W"),
    ])
    build(tmp_path, tmp_path / "out", min_stations=1)
    path = (tmp_path / "out" / "emissoes.parquet").as_posix()
    assert duckdb.connect().execute(
        f"SELECT geracao, tx_mhz, rx_mhz, largura_mhz FROM '{path}' ORDER BY tx_mhz").fetchall() == [
        ("4G", 788.0, 733.0, 10.0), ("2G", 945.2, 900.2, 0.2), ("3G", 2112.5, 1922.5, 2.5),
        ("3G", 2140.0, None, 5.0), ("3G", 2150.0, None, 5.0),  # "nan" e "#N/A" viram ausentes
        ("4G", 2630.0, None, None), ("5G", 3550.0, 3550.0, 100.0)]


def test_municipality_tie_is_deterministic(tmp_path):
    write_raw(tmp_path, [line("1", ibge="3550308"), line("2", ibge="3509502")])
    build(tmp_path, tmp_path / "out", min_stations=1)
    path = (tmp_path / "out" / "sites.parquet").as_posix()
    assert duckdb.connect().execute(
        f"SELECT codigo_ibge, municipio_divergente FROM '{path}'").fetchall() == [("3509502", True)]


def test_validation_blocks_output(tmp_path):
    write_raw(tmp_path, [line("1", ibge="3550308")])
    with pytest.raises(ValueError, match="validacao falhou"):
        build(tmp_path, tmp_path / "out", min_stations=10)
    assert not (tmp_path / "out" / "sites.parquet").exists()


MOSAICO_COLUNAS = [
    "NomeEntidade", "NumServico", "NumEstacao", "EnderecoEstacao", "CodMunicipio", "Tecnologia",
    "tipoTecnologia", "FreqTxMHz", "FreqRxMHz", "DesignacaoEmissao", "Azimute", "ClassInfraFisica",
    "CompartilhamentoInfraFisica", "AlturaAntena", "PotenciaTransmissorWatts", "GanhoAntena", "AnguloMeiaPotenciaAntena",
    "Latitude", "Longitude", "DataLicenciamento", "DataPrimeiroLicenciamento", "NomeEntidadeAssociado",
]


def mosaico_line(station, entity="VIVO", assoc="", alt="30", az="0", comp="sim", infra="Greenfield",
                 tech="LTE", tx="1830", lat="-23.5", lon="-46.6", service="010"):
    return {"NomeEntidade": entity, "NumServico": service, "NumEstacao": station, "EnderecoEstacao": "RUA B",
            "CodMunicipio": "3550308", "Tecnologia": tech, "tipoTecnologia": "", "FreqTxMHz": tx,
            "FreqRxMHz": "1735", "DesignacaoEmissao": "10M0G7W", "Azimute": az, "ClassInfraFisica": infra,
            "CompartilhamentoInfraFisica": comp, "AlturaAntena": alt, "PotenciaTransmissorWatts": "40",
            "GanhoAntena": "17", "AnguloMeiaPotenciaAntena": "65", "Latitude": lat, "Longitude": lon, "DataLicenciamento": "2026-12-01",
            "DataPrimeiroLicenciamento": "2020-01-01", "NomeEntidadeAssociado": assoc}


def write_mosaico(path, lines):
    pasta = path / "mosaico"
    pasta.mkdir()
    with (pasta / "SP.csv").open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=MOSAICO_COLUNAS, delimiter="|", quoting=csv.QUOTE_ALL)
        writer.writeheader()
        writer.writerows(lines)


def test_mosaico_adds_height_sharing_and_new_erbs(tmp_path):
    write_raw(tmp_path, [
        line("1", ibge="3550308"),
        line("3", operator="TIM", ibge="3550308"),
    ])
    write_mosaico(tmp_path, [
        mosaico_line("1", alt="25", az="30"),
        mosaico_line("1", alt="40", az="150"),
        mosaico_line("1", alt="0", az="270"),                       # altura zero e erro de cadastro
        mosaico_line("3", entity="TIM S.A.", assoc="TELEFONICA BRASIL S.A.", tech="LTE"),
        # ERB que so o Mosaico traz, e uma que nao e do SMP
        mosaico_line("9", entity="CLARO S.A.", tech="NR", tx="3550", lat="-23.51", lon="-46.61"),
        mosaico_line("8", service="019"),
    ])
    report = build(tmp_path, tmp_path / "out", min_stations=1)
    con = duckdb.connect()
    for table in ("erbs", "estacoes"):
        con.execute(f"CREATE VIEW {table} AS SELECT * FROM '{(tmp_path / 'out' / f'{table}.parquet').as_posix()}'")
    assert report["estacoes"] == 3 and report["erbs_so_no_mosaico"] == 1
    assert con.execute(
        "SELECT altura_min, altura_max, azimutes, compartilhamento, ran_indicio FROM erbs WHERE estacao = '1'"
    ).fetchone() == (25.0, 40.0, [30, 150, 270], "sim", False)
    # a ERB 3 foi licenciada em conjunto com a Vivo: indicio de RAN sharing (bit 16) sem a marca declarada
    assert con.execute(
        "SELECT parceira, ran_declarado, ran_licenciada_em_conjunto FROM erbs WHERE estacao = '3'"
    ).fetchone() == ("VIVO", False, True)
    assert con.execute("SELECT mascara FROM estacoes WHERE estacao = '3'").fetchone()[0] == 4 + 16
    # a ERB nova vira ponto, com 5G e faixa de 3500 MHz
    assert con.execute("SELECT mascara FROM estacoes WHERE estacao = '9'").fetchone()[0] == 8
    assert report["sites"] == 3
    # um setor por ERB e azimute, com a altura maxima do setor
    setores = duckdb.connect().execute(
        f"SELECT estacao, azimute, abertura, altura FROM '{(tmp_path / 'out' / 'setores.parquet').as_posix()}' "
        "WHERE estacao = '1' ORDER BY azimute").fetchall()
    assert setores == [("1", 30, 65, 25.0), ("1", 150, 65, 40.0), ("1", 270, 65, None)]


def test_build_without_mosaico_folder_still_works(tmp_path):
    write_raw(tmp_path, [line("1", ibge="3550308")])
    report = build(tmp_path, tmp_path / "out", min_stations=1)
    assert report["estacoes"] == 1 and "mosaico_linhas" not in report
