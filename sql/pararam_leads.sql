-- Imobiliárias com leads no CRM em pelo menos 2 dos 3 meses anteriores e nenhum desde o início do último mês fechado
WITH imobiliarias_feature_ativa AS (
  SELECT DISTINCT c.id_cliente, c.id_database
  FROM `loft-dl-marketplace.silver_product_vista.clientes` AS c
  INNER JOIN `loft-dl-marketplace.silver_product_vista.clientes_features` AS f ON c.id_cliente = f.id_cliente
  WHERE c.status = 'ATIVO' AND f.id_feature = 259 AND f.status = 'ATIVO'
),
ref AS (SELECT DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), MONTH) AS ultimo_fechado),
leads AS (
  SELECT i.id_cliente AS id_imobiliaria, DATE(l.data_cadastro) AS data_cadastro
  FROM `loft-dl-marketplace.staging.stg_union_all_crm_daily__clientes` AS l
  INNER JOIN `loft-dl-marketplace.staging.stg_union_all_crm_daily__agencias` AS a
    ON l.id_database = a.id_database AND l.id_agencia = a.id_agencia
  INNER JOIN imobiliarias_feature_ativa AS i ON a.id_imobiliaria = i.id_cliente AND a.id_database = i.id_database
  CROSS JOIN ref
  WHERE TRIM(l.veiculo_captacao) IN ('SITE IMOBILIÁRIA', 'SITE IMOBILIÃ¡RIA', 'SITE IMOBILIÁRIO', 'SITE IMOBILIÃ¡RIO')
    AND DATE(l.data_cadastro) >= DATE_SUB(ref.ultimo_fechado, INTERVAL 3 MONTH)
    AND DATE(l.data_cadastro) <= CURRENT_DATE()
),
resumo AS (
  SELECT
    l.id_imobiliaria,
    COUNTIF(l.data_cadastro < r.ultimo_fechado) AS leads_3_meses,
    COUNT(DISTINCT IF(l.data_cadastro < r.ultimo_fechado, DATE_TRUNC(l.data_cadastro, MONTH), NULL)) AS meses_com_lead,
    COUNTIF(l.data_cadastro >= r.ultimo_fechado) AS leads_desde_entao,
    MAX(l.data_cadastro) AS ultimo_lead
  FROM leads AS l CROSS JOIN ref AS r
  GROUP BY l.id_imobiliaria
)
SELECT
  c.nome_cliente AS imobiliaria,
  r.leads_3_meses,
  ROUND(r.leads_3_meses / 3, 1) AS media_mensal,
  FORMAT_DATE('%Y-%m-%d', r.ultimo_lead) AS ultimo_lead,
  c.status_financeiro
FROM resumo AS r
LEFT JOIN (SELECT id_cliente, ANY_VALUE(nome_cliente) AS nome_cliente, ANY_VALUE(status_financeiro) AS status_financeiro
           FROM `loft-dl-marketplace.silver_product_vista.clientes` GROUP BY id_cliente) AS c
  ON c.id_cliente = r.id_imobiliaria
WHERE r.meses_com_lead >= 2 AND r.leads_desde_entao = 0
ORDER BY r.leads_3_meses DESC
