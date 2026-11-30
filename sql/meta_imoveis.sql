-- Meta 2026: 90% das imobiliárias ativas (base do CMS) com pelo menos 1 imóvel publicado no site
WITH cms AS (
  SELECT
    brandid,
    CAST(loftclientcode AS STRING) AS id_cliente,
    newdata.domain AS dominio,
    newdata.deletedat AS deletedat,
    operation
  FROM `loft-dl-marketplace.bronze_gtm_capital.broker_event_log`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY brandid ORDER BY createdat DESC) = 1
),
imobiliarias_ativas AS (
  -- imobiliárias com pelo menos 1 site publicado no CMS (sem excluídos e sem previews)
  SELECT DISTINCT id_cliente
  FROM cms
  WHERE (deletedat IS NULL OR deletedat = '')
    AND operation != 'DELETE'
    AND id_cliente IS NOT NULL
    AND NOT (
      dominio IS NULL OR dominio = ''
      OR LOWER(dominio) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(dominio), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(dominio), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(dominio), r'preview|vercel')
    )
),
imoveis AS (
  SELECT
    CAST(id_cliente AS STRING) AS id_cliente,
    MAX(IFNULL(imoveis_ativos_venda_ver_web, 0) + IFNULL(imoveis_ativos_locacao_ver_web, 0)) AS imoveis_no_site
  FROM `loft-dl-marketplace.silver_product_vista.clientes`
  GROUP BY 1
),
base AS (
  SELECT a.id_cliente, IFNULL(i.imoveis_no_site, 0) AS imoveis_no_site
  FROM imobiliarias_ativas AS a
  LEFT JOIN imoveis AS i ON i.id_cliente = a.id_cliente
)
SELECT
  COUNT(*) AS imobiliarias_ativas,
  COUNTIF(imoveis_no_site > 0) AS com_imovel_publicado,
  COUNTIF(imoveis_no_site = 0) AS sem_imovel_publicado,
  ROUND(SAFE_DIVIDE(COUNTIF(imoveis_no_site > 0), COUNT(*)) * 100, 1) AS pct_atingido,
  90 AS meta_pct,
  GREATEST(0, CAST(CEIL(COUNT(*) * 0.9) AS INT64) - COUNTIF(imoveis_no_site > 0)) AS faltam_para_meta
FROM base
