"""Gera em dados/ os arquivos que servem de base para carregar um banco PostgreSQL.

CSV em UTF-8, separado por virgula. Colunas com varios valores usam "|" como separador.
"""
import shutil
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
OUT = ROOT / "dados"


def _lista(coluna):
    return f"array_to_string({coluna}, '|') AS {coluna}"


# a ordem das colunas precisa ser a mesma das tabelas de carga em banco/carregar.sql
CONSULTAS = {
    "municipios": """
        SELECT codigo_ibge, municipio, uf, uf_nome, regiao, regiao_intermediaria, regiao_imediata,
               ddd, populacao, ano_populacao, rank_pop, rank_pop_uf
        FROM '{origem}' ORDER BY codigo_ibge""",
    "sites": f"""
        SELECT site_id, local_id, operadora, lat, lon, codigo_ibge, geracoes_mask,
               {_lista('faixas_mhz')}, {_lista('geracao_faixa')}, {_lista('tipos_5g')},
               {_lista('infraestrutura')}, primeiro_licenciamento, ultimo_licenciamento, endereco,
               {_lista('estacoes')}, coord_divergente, municipio_divergente, metros_fora_municipio,
               fora_do_municipio
        FROM '{{origem}}' ORDER BY uf, codigo_ibge, operadora, lat, lon, site_id""",
    # altura, azimutes e compartilhamento vem do Mosaico (docs/MOSAICO.md); ficam vazios nas ERBs que ele nao traz
    "erbs": f"""
        SELECT estacao, site_id, operadora, no_mosaico, altura_min, altura_max, {_lista('azimutes')},
               potencia_max_w, ganho_max, compartilhamento, parceira, ran_declarado,
               ran_licenciada_em_conjunto, ran_indicio, ultimo_licenciamento_mosaico
        FROM '{{origem}}' ORDER BY site_id, estacao""",
    "emissoes": """
        SELECT site_id, geracao, tx_mhz, rx_mhz, largura_mhz
        FROM '{origem}' ORDER BY site_id, geracao, tx_mhz, rx_mhz, largura_mhz""",
    "cobertura": """
        SELECT codigo_ibge, operadora, tecnologia, periodo, area_coberta, moradores_cobertos,
               domicilios_cobertos, area_km2, moradores
        FROM '{origem}' ORDER BY codigo_ibge, tecnologia, operadora""",
}

MALHAS = ("malha_ufs.geojson", "malha_municipios.geojson", "malha_detalhada.geojson")


def exportar(processed=PROCESSED, raw=RAW, out=OUT):
    processed, raw, out = Path(processed), Path(raw), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    con = duckdb.connect()
    linhas = {}
    for nome, consulta in CONSULTAS.items():
        origem = (processed / f"{nome}.parquet").as_posix().replace("'", "''")
        destino = (out / f"{nome}.csv").as_posix().replace("'", "''")
        sql = consulta.format(origem=origem)
        con.execute(f"COPY ({sql}) TO '{destino}' (FORMAT csv, HEADER true)")
        linhas[nome] = con.execute(f"SELECT count(*) FROM ({sql})").fetchone()[0]
    for malha in MALHAS:
        shutil.copyfile(raw / malha, out / malha)
    con.close()
    return linhas


if __name__ == "__main__":
    print(exportar())
