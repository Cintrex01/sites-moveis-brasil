-- Carrega os CSVs de dados/ substituindo o conteudo atual. Executar na raiz do repositorio:
--   psql -v ON_ERROR_STOP=1 -d sites -f banco/carregar.sql
-- Tudo roda em uma transacao: se algo falhar, os dados anteriores permanecem.
\encoding UTF8
-- data da base de sites que gerou os CSVs; ajustar ao trocar os arquivos
\set referencia '2026-11-24'

BEGIN;

-- DELETE em vez de TRUNCATE: a aplicacao continua lendo os dados anteriores ate o COMMIT.
-- A ordem respeita as chaves estrangeiras.
DELETE FROM emissao;
DELETE FROM estacao;
DELETE FROM site;
DELETE FROM cobertura;
DELETE FROM municipio;
DELETE FROM carga;

\copy municipio FROM 'dados/municipios.csv' WITH (FORMAT csv, HEADER true)

-- tabela intermediaria: as listas chegam como texto separado por "|"
CREATE TEMP TABLE site_csv (
    site_id text, local_id text, operadora text, lat double precision, lon double precision,
    codigo_ibge text, geracoes smallint, faixas_mhz text, geracao_faixa text, tipos_5g text,
    infraestrutura text, primeiro_licenciamento date, ultimo_licenciamento date, endereco text,
    estacoes text, coord_divergente boolean, municipio_divergente boolean,
    metros_fora_municipio integer, fora_do_municipio boolean
) ON COMMIT DROP;

\copy site_csv FROM 'dados/sites.csv' WITH (FORMAT csv, HEADER true)

INSERT INTO site
SELECT site_id, local_id, operadora, lat, lon, codigo_ibge, geracoes,
       coalesce(string_to_array(faixas_mhz, '|'), '{}')::integer[],
       coalesce(string_to_array(geracao_faixa, '|'), '{}'),
       coalesce(string_to_array(tipos_5g, '|'), '{}'),
       coalesce(string_to_array(infraestrutura, '|'), '{}'),
       primeiro_licenciamento, ultimo_licenciamento, endereco,
       coord_divergente, municipio_divergente, metros_fora_municipio, fora_do_municipio
FROM site_csv;

INSERT INTO estacao (numero, site_id)
SELECT unnest(string_to_array(estacoes, '|')), site_id FROM site_csv;

\copy emissao FROM 'dados/emissoes.csv' WITH (FORMAT csv, HEADER true)

\copy cobertura FROM 'dados/cobertura.csv' WITH (FORMAT csv, HEADER true)

INSERT INTO carga (referencia_sites) VALUES (:'referencia');

COMMIT;

-- libera para reuso o espaco das linhas apagadas e atualiza as estatisticas
VACUUM ANALYZE municipio, site, estacao, emissao, cobertura, carga;

-- conferencia: com os arquivos originais, ver os valores esperados no guia
SELECT 'municipio' AS tabela, count(*) AS linhas FROM municipio
UNION ALL SELECT 'site', count(*) FROM site
UNION ALL SELECT 'estacao', count(*) FROM estacao
UNION ALL SELECT 'emissao', count(*) FROM emissao
UNION ALL SELECT 'cobertura', count(*) FROM cobertura;
