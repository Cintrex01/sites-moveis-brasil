import json
import sys
from pathlib import Path

import duckdb
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
from cobertura import build_coverage  # noqa: E402
from download import latest_coverage_member  # noqa: E402
from export_web import export_coverage  # noqa: E402

HEADER = ("Código Município;Município;UF;Tecnologia;Operadora;Período;% área coberta;"
          "% moradores cobertos;% domicilios cobertos;Área (km2);Moradores;Domicílios")


def prepare(path, lines):
    (path / "cobertura_municipios.csv").write_text("\n".join([HEADER, *lines]), encoding="utf-8-sig")
    duckdb.connect().execute(
        f"COPY (SELECT * FROM (VALUES ('3550308'), ('3509502')) t(codigo_ibge)) "
        f"TO '{(path / 'municipios.parquet').as_posix()}' (FORMAT parquet)")


def line(code, tech="5G", operator="Todas", area="0,5", people="0,75"):
    return f"{code};X;SP;{tech};{operator};09-2026;{area};{people};{people};100,5;1000;400"


def test_converts_decimals_and_drops_water_and_combined_technologies(tmp_path):
    prepare(tmp_path, [line("3550308"), line("3550308", tech="4G5G"),
                       line("4300001", people=""), line("3509502", people="1")])
    report = build_coverage(tmp_path, tmp_path, min_cities=2)
    assert report == {"periodo": "09-2026", "municipios": 2,
                      "moradores_cobertos_brasil": {"5G": 0.875}}
    rows = duckdb.sql(f"SELECT codigo_ibge, tecnologia, moradores_cobertos, area_km2 FROM "
                      f"'{(tmp_path / 'cobertura.parquet').as_posix()}' ORDER BY 1").fetchall()
    assert rows == [("3509502", "5G", 1.0, 100.5), ("3550308", "5G", 0.75, 100.5)]


@pytest.mark.parametrize("people", ["75", "", "abc"])
def test_invalid_percentage_blocks_output(tmp_path, people):
    prepare(tmp_path, [line("3550308", people=people)])
    with pytest.raises(ValueError, match="percentuais"):
        build_coverage(tmp_path, tmp_path, min_cities=1)
    assert not (tmp_path / "cobertura.parquet").exists()


def test_web_export_follows_city_order_and_marks_missing(tmp_path):
    prepare(tmp_path, [line("3550308"), line("3550308", operator="TIM", people="0,5")])
    build_coverage(tmp_path, tmp_path, min_cities=1)
    export_coverage(duckdb.connect(), tmp_path, tmp_path, ["3509502", "3550308"])
    data = json.loads((tmp_path / "cobertura.json").read_text(encoding="utf-8"))
    assert data["operadoras"] == ["TIM", "Todas"]
    assert data["moradores"] == [None, 1000]
    five = data["tecnologias"].index("5G")
    assert data["pessoas"][five] == [[None, 5000], [None, 7500]]
    assert data["area"][five] == [[None, 5000], [None, 5000]]


def test_picks_latest_quarter():
    names = ["Cobertura_2026_09_Setores.csv", "Cobertura_2025_12_Municipios.csv",
             "Cobertura_2026_09_Municipios.csv", "Cobertura_2026_06_Municipios.csv"]
    assert latest_coverage_member(names) == "Cobertura_2026_09_Municipios.csv"
