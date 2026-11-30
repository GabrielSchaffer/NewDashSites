-- Cliques em "Fazer upgrade agora" no CMS (só a própria imobiliária, role broker-admin), desde fev/2026
-- drawer_upgrade_click = botão do painel "Compare os planos"; page_upgrade_click = botão da página de upgrade
WITH ev AS (
  SELECT
    brandid,
    eventtype,
    FORMAT_DATE('%Y-%m', DATE_TRUNC(DATE(TIMESTAMP(createdat)), MONTH)) AS mes,
    DATE_TRUNC(DATE(TIMESTAMP(createdat)), MONTH) = DATE_TRUNC(CURRENT_DATE(), MONTH) AS e_parcial
  FROM `loft-dl-marketplace.bronze_gtm_capital.cms_user_activity`
  WHERE eventcategory = 'upsell'
    AND role = 'broker-admin'
    AND eventtype IN ('drawer_upgrade_click', 'page_upgrade_click')
    AND DATE(TIMESTAMP(createdat)) BETWEEN '2026-02-01' AND CURRENT_DATE()
)
SELECT
  mes,
  IF(LOGICAL_OR(e_parcial), 1, 0) AS parcial,
  COUNTIF(eventtype = 'drawer_upgrade_click') AS cliques_comparar,
  COUNTIF(eventtype = 'page_upgrade_click') AS cliques_pagina,
  COUNT(*) AS cliques_total,
  COUNT(DISTINCT brandid) AS imobiliarias
FROM ev
GROUP BY mes
UNION ALL
SELECT
  'Total', 0,
  COUNTIF(eventtype = 'drawer_upgrade_click'),
  COUNTIF(eventtype = 'page_upgrade_click'),
  COUNT(*),
  COUNT(DISTINCT brandid)
FROM ev
ORDER BY mes
