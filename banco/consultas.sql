-- Consultas de referencia das telas. Servem de base para a API e de teste de aceite da carga.
-- Cada consulta traz um exemplo fixo; na API os valores entram como parametros.

-- name: resumo
SELECT count(*) AS sites,
       count(DISTINCT local_id) AS locais,
       count(DISTINCT codigo_ibge) AS municipios_com_site,
       round(100.0 * count(*) FILTER (WHERE geracoes & 8 > 0) / count(*), 1) AS pct_5g
FROM site;

-- name: top50_sem_5g_por_operadora
SELECT s.operadora, count(*) AS sites
FROM site s
JOIN municipio m USING (codigo_ibge)
WHERE m.rank_pop <= 50 AND s.geracoes & 8 = 0
GROUP BY s.operadora
ORDER BY sites DESC, s.operadora;

-- name: mapa_por_estado
-- "base" segue local e operadora; "recorte" tambem segue a tecnologia (aqui, contem 5G)
WITH por_municipio AS (
    SELECT codigo_ibge, count(*) AS base, count(*) FILTER (WHERE geracoes & 8 = 8) AS recorte
    FROM site
    GROUP BY codigo_ibge
)
SELECT m.uf,
       sum(coalesce(p.recorte, 0)) AS recorte,
       sum(coalesce(p.base, 0)) AS base,
       sum(m.populacao) AS populacao
FROM municipio m
LEFT JOIN por_municipio p USING (codigo_ibge)
GROUP BY m.uf
ORDER BY recorte DESC, m.uf;

-- name: comparativo
SELECT operadora,
       count(*) AS sites,
       count(*) FILTER (WHERE geracoes & 1 > 0) AS com_2g,
       count(*) FILTER (WHERE geracoes & 2 > 0) AS com_3g,
       count(*) FILTER (WHERE geracoes & 4 > 0) AS com_4g,
       count(*) FILTER (WHERE geracoes & 8 > 0) AS com_5g,
       count(DISTINCT codigo_ibge) AS municipios,
       count(DISTINCT codigo_ibge) FILTER (WHERE geracoes & 8 > 0) AS municipios_5g
FROM site
GROUP BY operadora
ORDER BY sites DESC, operadora;

-- name: lacuna_sem_5g
SELECT count(*) AS municipios, sum(m.populacao) AS populacao
FROM municipio m
WHERE NOT EXISTS (
    SELECT 1 FROM site s WHERE s.codigo_ibge = m.codigo_ibge AND s.geracoes & 8 > 0
);

-- name: lacuna_uma_operadora
SELECT count(*) AS municipios, sum(populacao) AS populacao
FROM (
    SELECT m.codigo_ibge, m.populacao
    FROM municipio m
    JOIN site s USING (codigo_ibge)
    GROUP BY m.codigo_ibge, m.populacao
    HAVING count(DISTINCT s.operadora) = 1
) unicos;

-- name: cobertura_brasil
-- media ponderada pelos moradores, uniao de todas as operadoras
SELECT tecnologia,
       round((100 * sum(moradores_cobertos * moradores) / sum(moradores))::numeric, 2) AS pct_moradores
FROM cobertura
WHERE operadora = 'Todas'
GROUP BY tecnologia
ORDER BY tecnologia;

-- name: busca_estacao
SELECT e.numero, s.operadora, m.nome, m.uf, s.lat, s.lon
FROM estacao e
JOIN site s USING (site_id)
JOIN municipio m USING (codigo_ibge)
WHERE e.numero = '1014473184';
