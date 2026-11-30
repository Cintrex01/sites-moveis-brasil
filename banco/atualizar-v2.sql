-- Somente para um banco criado com a primeira versao: cria a tabela de frequencias.
--   psql -v ON_ERROR_STOP=1 -d sites -f banco/atualizar-v2.sql
-- Executar como o dono das tabelas, antes de banco/carregar.sql. Pode ser repetido sem prejuizo.
BEGIN;

CREATE TABLE IF NOT EXISTS emissao (
    site_id     text NOT NULL REFERENCES site ON DELETE CASCADE,
    geracao     text,             -- 2G, 3G, 4G, 5G
    tx_mhz      double precision, -- transmissao da estacao
    rx_mhz      double precision, -- recepcao da estacao
    largura_mhz double precision
);
CREATE INDEX IF NOT EXISTS emissao_site_idx ON emissao (site_id);

-- uma tabela nova nao herda as permissoes dadas antes
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sites_app') THEN
        GRANT SELECT ON emissao TO sites_app;
    END IF;
END
$$;

COMMIT;
