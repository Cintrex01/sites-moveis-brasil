"""Resume, por ERB, os CSVs da consulta publica de licenciamento da Anatel (Mosaico).

O arquivo aberto Estacoes_SMP.csv nao traz altura da antena, azimute, potencia nem o compartilhamento de
infraestrutura; o Mosaico traz. As duas fontes usam o mesmo numero de estacao, entao a juncao e direta.
O Mosaico nao tem download pronto: os CSVs (um por UF, so o servico 010) sao baixados pela pagina
https://sistemas.anatel.gov.br/se/public/view/b/licenciamento.php e ficam em data/raw/mosaico/.
O passo a passo esta em docs/MOSAICO.md.
"""
from pathlib import Path

# O nome da empresa no Mosaico varia (caixa, acentos corrompidos, sufixos): este mapa leva cada nome
# ao mesmo nome de operadora usado em sites.parquet. Empresas de torre ou de infraestrutura ficam de fora.
_OPERADORAS = (
    ("TELEF%", "VIVO"), ("VIVO%", "VIVO"), ("TIM S%", "TIM"), ("CLARO%", "CLARO"), ("ALGAR%", "ALGAR"),
    ("BRISANET%", "BRISANET"), ("UNIFIQUE%", "UNIFIQUE"), ("SERCOMTEL%", "SERCOMTEL"), ("IEZ%", "IEZ"),
    ("AMAZONIA%", "AMAZONIA 5G"), ("GIGA%", "GIGA+"),
)

# altura valida: a Anatel diz que deve ser menor que 200 m; zero ou negativo e erro de cadastro
ALTURA_MAXIMA_M = 200


def _operadora(coluna):
    nome = f"upper(trim({coluna}))"
    casos = " ".join(f"WHEN {nome} LIKE '{padrao}' THEN '{operadora}'" for padrao, operadora in _OPERADORAS)
    return f"CASE {casos} END"


def _numero(coluna):
    return f"try_cast(replace(trim({coluna}), ',', '.') AS DOUBLE)"


# uma linha por ERB. A altura varia entre as antenas (setores) da mesma ERB: guarda a menor e a maior.
MOSAICO_SQL = f"""
CREATE TABLE mosaico_erb AS
WITH linha AS (
    SELECT NumEstacao AS estacao,
           {_operadora('NomeEntidade')} AS operadora,
           {_operadora('NomeEntidadeAssociado')} AS associada,
           {_numero('AlturaAntena')} AS altura,
           {_numero('Azimute')} AS azimute,
           {_numero('PotenciaTransmissorWatts')} AS potencia,
           {_numero('GanhoAntena')} AS ganho,
           lower(trim(ClassInfraFisica)) AS infra,
           lower(trim(CompartilhamentoInfraFisica)) AS compartilha,
           try_cast(DataLicenciamento AS DATE) AS ultimo_lic
    FROM mosaico_bruto
    WHERE trim(NumServico) = '010'
)
SELECT estacao,
       min(altura) FILTER (WHERE altura > 0 AND altura <= {ALTURA_MAXIMA_M}) AS altura_min,
       max(altura) FILTER (WHERE altura > 0 AND altura <= {ALTURA_MAXIMA_M}) AS altura_max,
       coalesce(list_sort(list(DISTINCT round(azimute)::INTEGER) FILTER (WHERE azimute IS NOT NULL)), []) AS azimutes,
       max(potencia) FILTER (WHERE potencia > 0) AS potencia_max_w,
       max(ganho) AS ganho_max,
       -- "sim" em qualquer linha vale para a ERB; "nao" tambem aparece sem acento ("n?o") no arquivo
       CASE WHEN bool_or(compartilha = 'sim') THEN 'sim'
            WHEN bool_or(compartilha LIKE 'n_o') THEN 'nao'
            WHEN bool_or(compartilha = 'na') THEN 'na' END AS compartilhamento,
       -- licenciada junto com OUTRA operadora de celular (o Fistel associado e de outra empresa)
       min(associada) FILTER (WHERE associada IS NOT NULL AND associada IS DISTINCT FROM operadora) AS parceira,
       coalesce(bool_or(infra = 'ran sharing'), false) AS ran_declarado,
       max(ultimo_lic) AS ultimo_licenciamento
FROM linha
GROUP BY estacao;
"""

# um setor por ERB e azimute: abertura do feixe e altura. Alimenta as cunhas de direcao do mapa.
# A abertura fora de 10 a 180 graus e erro de cadastro e vira 65, a mediana do arquivo.
SETORES_SQL = f"""
CREATE TABLE mosaico_setor AS
SELECT NumEstacao AS estacao,
       round({_numero('Azimute')})::INTEGER % 360 AS azimute,
       coalesce(median({_numero('AnguloMeiaPotenciaAntena')})
                FILTER (WHERE {_numero('AnguloMeiaPotenciaAntena')} BETWEEN 10 AND 180), 65)::INTEGER AS abertura,
       max({_numero('AlturaAntena')}) FILTER (WHERE {_numero('AlturaAntena')} > 0
                                              AND {_numero('AlturaAntena')} <= {ALTURA_MAXIMA_M}) AS altura,
       -- tecnologia e frequencia que saem neste setor, no formato "4G:2370"
       coalesce(list_sort(list(DISTINCT CASE upper(trim(Tecnologia)) WHEN 'GSM' THEN '2G' WHEN 'EDGE' THEN '2G' WHEN 'WCDMA' THEN '3G' WHEN 'WDCMA' THEN '3G' WHEN 'LTE' THEN '4G' WHEN 'NR' THEN '5G' END || ':' || round({_numero('FreqTxMHz')})::INTEGER)
                FILTER (WHERE CASE upper(trim(Tecnologia)) WHEN 'GSM' THEN '2G' WHEN 'EDGE' THEN '2G' WHEN 'WCDMA' THEN '3G' WHEN 'WDCMA' THEN '3G' WHEN 'LTE' THEN '4G' WHEN 'NR' THEN '5G' END IS NOT NULL AND {_numero('FreqTxMHz')} IS NOT NULL)), []) AS tecnologias
FROM mosaico_bruto
WHERE trim(NumServico) = '010' AND {_numero('Azimute')} IS NOT NULL
GROUP BY NumEstacao, round({_numero('Azimute')})::INTEGER % 360;
"""

# ERBs que o Mosaico traz e o arquivo aberto ainda nao (o Mosaico e atualizado todo dia; o arquivo aberto
# fica semanas atras). As linhas ganham os nomes de coluna do arquivo aberto para entrar na mesma cadeia.
# A faixa sai da frequencia de transmissao: as faixas do SMP nao se sobrepoem.
NOVAS_SQL = f"""
CREATE VIEW mosaico_novas AS
SELECT NumEstacao AS "Número Estação",
       {_operadora('NomeEntidade')} AS "Empresa Estação",
       Latitude AS "Latitude decimal", Longitude AS "Longitude decimal",
       CASE upper(trim(Tecnologia)) WHEN 'GSM' THEN '2G' WHEN 'EDGE' THEN '2G' WHEN 'WCDMA' THEN '3G'
            WHEN 'WDCMA' THEN '3G' WHEN 'LTE' THEN '4G' WHEN 'NR' THEN '5G' END AS "Geração",
       CASE WHEN {_numero('FreqTxMHz')} < 600 THEN '450'
            WHEN {_numero('FreqTxMHz')} < 820 THEN '700'
            WHEN {_numero('FreqTxMHz')} < 900 THEN '850'
            WHEN {_numero('FreqTxMHz')} < 1000 THEN '900'
            WHEN {_numero('FreqTxMHz')} < 1900 THEN '1800'
            WHEN {_numero('FreqTxMHz')} < 2250 THEN '2100'
            WHEN {_numero('FreqTxMHz')} < 2450 THEN '2300'
            WHEN {_numero('FreqTxMHz')} < 3000 THEN '2500'
            WHEN {_numero('FreqTxMHz')} < 10000 THEN '3500'
            WHEN {_numero('FreqTxMHz')} IS NOT NULL THEN '26000' END AS "Faixa Estação",
       nullif(trim(tipoTecnologia), '') AS "Tipo de Tecnologia 5G",
       ClassInfraFisica AS "ClassInfraFisica",
       strftime(try_cast(DataPrimeiroLicenciamento AS DATE), '%d/%m/%Y') AS "Data Primeiro Licenciamento",
       strftime(try_cast(DataLicenciamento AS DATE), '%d/%m/%Y') AS "Data Licenciamento",
       EnderecoEstacao AS "EnderecoEstacao", NULL::VARCHAR AS "EndNumero", NULL::VARCHAR AS "EndBairro",
       nullif(trim(CodMunicipio), '') AS "Código IBGE", NULL::VARCHAR AS "Código Nacional",
       FreqTxMHz AS "FreqTxMHz", FreqRxMHz AS "FreqRxMHz", DesignacaoEmissao AS "Designação Emissão"
FROM mosaico_bruto
WHERE trim(NumServico) = '010'
  AND {_operadora('NomeEntidade')} IS NOT NULL
  AND NumEstacao NOT IN (SELECT "Número Estação" FROM bruto_aberto);
"""

MOSAICO_VAZIO_SQL = """
CREATE TABLE mosaico_erb (
    estacao VARCHAR, altura_min DOUBLE, altura_max DOUBLE, azimutes INTEGER[], potencia_max_w DOUBLE,
    ganho_max DOUBLE, compartilhamento VARCHAR, parceira VARCHAR, ran_declarado BOOLEAN,
    ultimo_licenciamento DATE);
CREATE TABLE mosaico_setor (estacao VARCHAR, azimute INTEGER, abertura INTEGER, altura DOUBLE, tecnologias VARCHAR[]);
"""


def carregar(con, pasta):
    """Cria a tabela mosaico_erb (vazia, se a pasta nao tiver CSV). Cria tambem a visao bruto (arquivo aberto + ERBs so do Mosaico). Devolve as linhas lidas."""
    arquivos = sorted(Path(pasta).glob("*.csv")) if pasta and Path(pasta).is_dir() else []
    if not arquivos:
        con.execute(MOSAICO_VAZIO_SQL)
        con.execute("CREATE VIEW bruto AS SELECT * FROM bruto_aberto")
        return 0
    lista = ", ".join("'" + a.as_posix().replace("'", "''") + "'" for a in arquivos)
    # o arquivo vem com valores entre aspas e acentos corrompidos; tudo e lido como texto
    con.execute(
        f"CREATE VIEW mosaico_bruto AS SELECT * FROM read_csv([{lista}], delim='|', quote='\"', "
        "escape='\"', header=true, all_varchar=true, union_by_name=true, sample_size=-1)")
    con.execute(MOSAICO_SQL)
    con.execute(SETORES_SQL)
    con.execute(NOVAS_SQL)
    # a base de ERBs e o arquivo aberto mais as ERBs que so o Mosaico traz
    con.execute("CREATE VIEW bruto AS SELECT * FROM bruto_aberto UNION ALL BY NAME SELECT * FROM mosaico_novas")
    return con.execute("SELECT count(*) FROM mosaico_bruto WHERE trim(NumServico) = '010'").fetchone()[0]
