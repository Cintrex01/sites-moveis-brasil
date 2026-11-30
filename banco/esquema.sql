-- Tabelas do projeto. Executar uma vez: psql -v ON_ERROR_STOP=1 -d sites -f banco/esquema.sql
BEGIN;

CREATE TABLE municipio (
    codigo_ibge          text PRIMARY KEY,
    nome                 text NOT NULL,
    uf                   text NOT NULL,
    uf_nome              text NOT NULL,
    regiao               text NOT NULL,
    regiao_intermediaria text,
    regiao_imediata      text,
    ddd                  text,
    populacao            bigint,
    ano_populacao        integer,
    rank_pop             integer, -- posicao por populacao no Brasil
    rank_pop_uf          integer  -- posicao por populacao no estado
);

-- um site = operadora + coordenada
CREATE TABLE site (
    site_id                text PRIMARY KEY,
    local_id               text NOT NULL, -- igual para sites na mesma coordenada
    operadora              text NOT NULL,
    lat                    double precision NOT NULL,
    lon                    double precision NOT NULL,
    codigo_ibge            text NOT NULL REFERENCES municipio,
    geracoes               smallint NOT NULL CHECK (geracoes BETWEEN 0 AND 15), -- 2G=1 3G=2 4G=4 5G=8
    faixas_mhz             integer[] NOT NULL,
    geracao_faixa          text[] NOT NULL,
    tipos_5g               text[] NOT NULL,
    infraestrutura         text[] NOT NULL,
    primeiro_licenciamento date,
    ultimo_licenciamento   date,
    endereco               text,
    coord_divergente       boolean NOT NULL,
    municipio_divergente   boolean NOT NULL,
    metros_fora_municipio  integer,
    fora_do_municipio      boolean
);
CREATE INDEX site_municipio_idx ON site (codigo_ibge);
CREATE INDEX site_operadora_idx ON site (operadora);
CREATE INDEX site_local_idx ON site (local_id);
CREATE INDEX site_coordenada_idx ON site (lat, lon);

-- numero de estacao da Anatel, chave para cruzar com dados internos
CREATE TABLE estacao (
    numero  text PRIMARY KEY,
    site_id text NOT NULL REFERENCES site ON DELETE CASCADE
);
CREATE INDEX estacao_site_idx ON estacao (site_id);

-- combinacoes distintas de frequencia e largura de banda de cada site
CREATE TABLE emissao (
    site_id     text NOT NULL REFERENCES site ON DELETE CASCADE,
    geracao     text,             -- 2G, 3G, 4G, 5G
    tx_mhz      double precision, -- transmissao da estacao
    rx_mhz      double precision, -- recepcao da estacao
    largura_mhz double precision
);
CREATE INDEX emissao_site_idx ON emissao (site_id);

-- estimativa da Anatel por municipio; a operadora 'Todas' e a uniao de todas
CREATE TABLE cobertura (
    codigo_ibge         text NOT NULL REFERENCES municipio,
    operadora           text NOT NULL,
    tecnologia          text NOT NULL, -- Todas, 2G, 3G, 4G, 5G
    periodo             text NOT NULL, -- MM-AAAA
    area_coberta        double precision NOT NULL, -- fracao de 0 a 1
    moradores_cobertos  double precision NOT NULL, -- fracao de 0 a 1
    domicilios_cobertos double precision,
    area_km2            double precision,
    moradores           bigint,
    PRIMARY KEY (codigo_ibge, operadora, tecnologia)
);
CREATE INDEX cobertura_consulta_idx ON cobertura (tecnologia, operadora);

CREATE TABLE carga (
    carregado_em     timestamptz NOT NULL DEFAULT now(),
    referencia_sites date NOT NULL
);

COMMIT;
