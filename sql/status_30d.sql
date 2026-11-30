-- Base de imobiliárias com site no ar, sem as inadimplentes/bloqueadas há 30+ dias
-- Regra: sai da base quem está fora de "Regular" HOJE e tem boleto vencido há 30+ dias sem pagamento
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
imobs AS (  -- mesma base do card "Imobiliárias ativas" do painel
  SELECT DISTINCT id_cliente FROM cms_ativos WHERE NOT e_preview AND id_cliente IS NOT NULL
),
boletos AS (  -- última versão de cada boleto
  SELECT *
  FROM `loft-dl-marketplace.silver_product_vista.clientes_boletos`
  QUALIFY ROW_NUMBER() OVER (PARTITION BY id_boleto ORDER BY data_ref DESC) = 1
),
atraso_30d AS (  -- clientes com boleto vencido há 30+ dias e não pago
  SELECT
    CAST(id_cliente AS STRING) AS id_cliente,
    MAX(DATE_DIFF(CURRENT_DATE(), data_vencimento, DAY)) AS maior_atraso_dias
  FROM boletos
  WHERE data_pagamento IS NULL
    AND IFNULL(valor_pago, 0) = 0
    AND data_vencimento <= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY)
    AND NOT REGEXP_CONTAINS(UPPER(CONCAT(IFNULL(status, ''), ' ', IFNULL(situacao, ''))), r'CANCEL|ESTORN|BAIXAD|SUBSTITU')
  GROUP BY 1
),
status_hoje AS (
  SELECT CAST(id_cliente AS STRING) AS id_cliente,
    ANY_VALUE(status_financeiro) AS st_hoje,
    MAX(IFNULL(imoveis_ativos_venda_ver_web, 0) + IFNULL(imoveis_ativos_locacao_ver_web, 0)) AS imoveis_web
  FROM `loft-dl-marketplace.silver_product_vista.clientes`
  GROUP BY 1
),
sites_pub AS (
  SELECT DISTINCT CAST(id_cliente AS STRING) AS id_cliente, account_id
  FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
  WHERE status_site = 'ATIVO' AND data_exclusao IS NULL
),
portal_ids AS (
  SELECT DISTINCT s.id_cliente
  FROM sites_pub AS s
  JOIN (SELECT DISTINCT advertiser_agency_id FROM `loft-dl-marketplace.gold_supply.listings` WHERE is_published IS TRUE) AS l
    ON l.advertiser_agency_id = s.account_id
),
base AS (
  SELECT
    i.id_cliente,
    h.st_hoje,
    IFNULL(h.imoveis_web, 0) AS imoveis_web,
    p.id_cliente IS NOT NULL AS no_portal,
    (IFNULL(h.st_hoje, 'Regular') != 'Regular' AND a.id_cliente IS NOT NULL) AS irregular_30d
  FROM imobs AS i
  LEFT JOIN status_hoje AS h USING (id_cliente)
  LEFT JOIN atraso_30d AS a USING (id_cliente)
  LEFT JOIN portal_ids AS p USING (id_cliente)
)
SELECT
  COUNT(*)                                                             AS base_total,
  COUNTIF(irregular_30d)                                               AS removidas_30d,
  COUNTIF(irregular_30d AND st_hoje = 'Inadimplente')                  AS removidas_inadimplente,
  COUNTIF(irregular_30d AND st_hoje LIKE 'Bloq%')                      AS removidas_bloqueado,
  COUNTIF(st_hoje != 'Regular' AND NOT irregular_30d)                  AS irregulares_menos_30d_mantidas,
  COUNTIF(NOT irregular_30d)                                           AS base_em_dia,
  COUNTIF(no_portal AND NOT irregular_30d)                             AS em_dia_no_portal,
  ROUND(100 * SAFE_DIVIDE(COUNTIF(no_portal AND NOT irregular_30d), COUNTIF(NOT irregular_30d)), 1) AS pct_portal,
  COUNTIF(imoveis_web > 0 AND NOT irregular_30d)                       AS em_dia_com_imovel,
  ROUND(100 * SAFE_DIVIDE(COUNTIF(imoveis_web > 0 AND NOT irregular_30d), COUNTIF(NOT irregular_30d)), 1) AS pct_com_imovel,
  COUNTIF(no_portal AND imoveis_web > 0 AND NOT irregular_30d)         AS em_dia_site_e_portal,
  ROUND(100 * SAFE_DIVIDE(COUNTIF(no_portal AND imoveis_web > 0 AND NOT irregular_30d), COUNTIF(NOT irregular_30d)), 1) AS pct_site_e_portal
FROM base
