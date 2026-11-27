"""Transforma a cobertura por municipio da Anatel em data/processed/cobertura.parquet.

Os percentuais sao estimativas da Anatel sobre a base do Censo, de 0 a 1 apesar do "%" no
nome das colunas. "Todas" e a uniao das operadoras.
"""
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "processed"

# combinacoes como "4G5G" ficam de fora
TECHNOLOGIES = ("Todas", "2G", "3G", "4G", "5G")


def build_coverage(raw=RAW, out=OUT, min_cities=5_500):
    raw, out = Path(raw), Path(out)
    con = duckdb.connect()
    source = (raw / "cobertura_municipios.csv").as_posix().replace("'", "''")
    cities = (out / "municipios.parquet").as_posix().replace("'", "''")

    def number(column):
        return f"try_cast(replace(\"{column}\", ',', '.') AS DOUBLE)"

    wanted = ", ".join(f"'{t}'" for t in TECHNOLOGIES)
    # o join descarta os codigos que nao sao municipios (massas d'agua)
    con.execute(f"""
        CREATE TABLE cobertura AS
        SELECT "Código Município" AS codigo_ibge,
               "Operadora" AS operadora,
               "Tecnologia" AS tecnologia,
               "Período" AS periodo,
               {number("% área coberta")} AS area_coberta,
               {number("% moradores cobertos")} AS moradores_cobertos,
               {number("% domicilios cobertos")} AS domicilios_cobertos,
               {number("Área (km2)")} AS area_km2,
               try_cast("Moradores" AS BIGINT) AS moradores
        FROM read_csv('{source}', delim=';', header=true, quote='"', all_varchar=true)
        WHERE "Tecnologia" IN ({wanted})
          AND "Código Município" IN (SELECT codigo_ibge FROM '{cities}')
    """)

    def one(sql):
        return con.execute(sql).fetchone()[0]

    problems = []
    found = one("SELECT count(DISTINCT codigo_ibge) FROM cobertura WHERE operadora = 'Todas'")
    if found < min_cities:
        problems.append(f"apenas {found} municipios (minimo {min_cities})")
    if one("SELECT count(DISTINCT periodo) FROM cobertura") != 1:
        problems.append("mais de um periodo no arquivo")
    if one("SELECT count(*) FROM (SELECT codigo_ibge, operadora, tecnologia FROM cobertura "
           "GROUP BY ALL HAVING count(*) > 1)"):
        problems.append("linhas repetidas por municipio, operadora e tecnologia")
    # coalesce: um valor que nao virou numero tambem reprova
    if one("SELECT count(*) FROM cobertura WHERE NOT coalesce(area_coberta BETWEEN 0 AND 1 "
           "AND moradores_cobertos BETWEEN 0 AND 1, false)"):
        problems.append("percentuais ausentes ou fora de 0 a 1")
    if problems:
        raise ValueError("validacao da cobertura falhou: " + "; ".join(problems))

    partial = out / "cobertura.parquet.part"
    target = partial.as_posix().replace("'", "''")
    con.execute(f"COPY (SELECT * FROM cobertura ORDER BY codigo_ibge, tecnologia, operadora) "
                f"TO '{target}' (FORMAT parquet, COMPRESSION zstd)")
    partial.replace(out / "cobertura.parquet")

    national = con.execute("""
        SELECT tecnologia, sum(moradores_cobertos * moradores) / sum(moradores)
        FROM cobertura WHERE operadora = 'Todas' GROUP BY 1 ORDER BY 1""").fetchall()
    report = {
        "periodo": one("SELECT any_value(periodo) FROM cobertura"),
        "municipios": found,
        "moradores_cobertos_brasil": {t: round(v, 4) for t, v in national},
    }
    con.close()
    return report


if __name__ == "__main__":
    print(build_coverage())
