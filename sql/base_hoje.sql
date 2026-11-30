-- Foto de hoje: sites e previews (log do CMS), imobiliárias, situação financeira, portfólio e Portal Loft
WITH cms AS (
  SELECT brandid, CAST(loftclientcode AS STRING) AS id_cliente, newdata.domain AS dominio, newdata.deletedat AS deletedat, operation
  FROM `loft-dl-marketplace.bronze_gtm_capital.broker_event_log`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY brandid ORDER BY createdat DESC) = 1
),
cms_ativos AS (
  SELECT *,
    (dominio IS NULL OR dominio = '' OR LOWER(dominio) LIKE '%loftpreview.com.br'
     OR REGEXP_CONTAINS(LOWER(dominio), r'localhost|127\.0\.0\.1')
     OR REGEXP_CONTAINS(LOWER(dominio), r'teste|(^|[.-])test|staging|homolog')
     OR REGEXP_CONTAINS(LOWER(dominio), r'preview|vercel')) AS e_preview
  FROM cms
  WHERE (deletedat IS NULL OR deletedat = '') AND operation != 'DELETE'
),
imobs AS (
  SELECT DISTINCT id_cliente FROM cms_ativos WHERE NOT e_preview AND id_cliente IS NOT NULL
),
financeiro AS (
  SELECT
    COUNTIF(c.status_financeiro = 'Regular') AS regular,
    COUNTIF(c.status_financeiro IS NOT NULL AND c.status_financeiro != 'Regular' AND NOT REGEXP_CONTAINS(LOWER(c.status_financeiro), r'bloq')) AS inadimplente,
    COUNTIF(REGEXP_CONTAINS(LOWER(IFNULL(c.status_financeiro, '')), r'bloq')) AS bloqueado
  FROM imobs AS i
  LEFT JOIN (SELECT CAST(id_cliente AS STRING) AS id_cliente, ANY_VALUE(status_financeiro) AS status_financeiro
             FROM `loft-dl-marketplace.silver_product_vista.clientes` GROUP BY 1) AS c
    ON c.id_cliente = i.id_cliente
),
contratadas AS (
  SELECT DISTINCT c.id_cliente,
    IFNULL(c.imoveis_ativos_venda_ver_web, 0) + IFNULL(c.imoveis_ativos_locacao_ver_web, 0) AS imoveis_web
  FROM `loft-dl-marketplace.silver_product_vista.clientes` AS c
  INNER JOIN `loft-dl-marketplace.silver_product_vista.clientes_features` AS f ON c.id_cliente = f.id_cliente
  WHERE c.status = 'ATIVO' AND f.id_feature = 259 AND f.status = 'ATIVO'
),
sites_pub AS (
  SELECT id_cliente, id_database, account_id,
    IFNULL(imoveis_ativos_venda_ver_web, 0) AS venda, IFNULL(imoveis_ativos_locacao_ver_web, 0) AS locacao
  FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
  WHERE status_site = 'ATIVO' AND data_exclusao IS NULL
    AND NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
),
por_base AS (
  SELECT id_database, MAX(venda) AS venda, MAX(locacao) AS locacao FROM sites_pub GROUP BY id_database
),
portal AS (
  SELECT COUNT(DISTINCT s.id_cliente) AS imobiliarias_no_portal
  FROM sites_pub AS s
  INNER JOIN (SELECT DISTINCT advertiser_agency_id FROM `loft-dl-marketplace.gold_supply.listings` WHERE is_published IS TRUE) AS l
    ON l.advertiser_agency_id = s.account_id
)
SELECT
  (SELECT COUNTIF(NOT e_preview) FROM cms_ativos) AS sites_publicados,
  (SELECT COUNTIF(e_preview) FROM cms_ativos) AS previews,
  (SELECT COUNT(*) FROM imobs) AS imobiliarias_ativas,
  f.regular, f.inadimplente, f.bloqueado,
  (SELECT COUNT(*) FROM contratadas) AS imobiliarias_base_portfolio,
  (SELECT COUNTIF(imoveis_web > 0) FROM contratadas) AS imobiliarias_com_publicados,
  (SELECT imobiliarias_no_portal FROM portal) AS imobiliarias_no_portal,
  (SELECT SUM(venda) FROM por_base) AS anuncios_venda,
  (SELECT SUM(locacao) FROM por_base) AS anuncios_locacao
FROM financeiro AS f
