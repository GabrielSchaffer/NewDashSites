-- Métricas mensais do produto, jan/2026 até o mês atual (mês atual = parcial)
WITH meses AS (
  SELECT m AS mes
  FROM UNNEST(GENERATE_DATE_ARRAY('2026-01-01', DATE_TRUNC(CURRENT_DATE(), MONTH), INTERVAL 1 MONTH)) AS m
),
ev AS (
  SELECT DATE_TRUNC(data_ref, MONTH) AS mes, data_ref, hostname, nome_evento, tipo_evento, tipo_pagina
  FROM `loft-dl-marketplace.gold_loft_sites.sites_eventos_gtm`
  WHERE data_ref BETWEEN '2026-01-01' AND CURRENT_DATE()
    AND (nome_evento = 'pageview' OR tipo_evento IN ('contato whatsapp', 'form lead imóvel', 'ligar', 'agendar visita', 'email', 'form de contato'))
    AND NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
),
trafego AS (
  SELECT
    mes,
    COUNT(DISTINCT data_ref) AS dias,
    MAX(data_ref) AS ultimo_dia,
    COUNTIF(nome_evento = 'pageview') AS pageviews,
    COUNTIF(nome_evento = 'pageview' AND tipo_pagina = 'busca') AS views_busca,
    COUNTIF(nome_evento = 'pageview' AND tipo_pagina = 'detalhe') AS views_imovel,
    COUNT(DISTINCT IF(nome_evento = 'pageview' AND tipo_pagina = 'detalhe', hostname, NULL)) AS sites_ativos_produto,
    COUNTIF(tipo_evento = 'contato whatsapp') AS cliques_whatsapp,
    COUNTIF(tipo_evento = 'form lead imóvel') AS cliques_form_imovel,
    COUNTIF(tipo_evento = 'ligar') AS cliques_ligar,
    COUNTIF(tipo_evento = 'agendar visita') AS cliques_agendar,
    COUNTIF(tipo_evento = 'email') AS cliques_email,
    COUNTIF(tipo_evento = 'form de contato') AS cliques_form_contato
  FROM ev
  GROUP BY mes
),
visitantes AS (
  SELECT DATE_TRUNC(data_ref, MONTH) AS mes, COUNT(DISTINCT id_usuario) AS visitantes
  FROM `loft-dl-marketplace.silver_loft_sites.eventos_gtm`
  WHERE data_ref BETWEEN '2026-01-01' AND CURRENT_DATE()
    AND NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
  GROUP BY mes
),
clientes_com_site AS (
  -- imobiliárias que já tiveram site publicado (ativo ou excluído depois): o lead entregue no mês não muda se a imobiliária sair
  SELECT DISTINCT id_cliente, id_database
  FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
  WHERE NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
),
leads AS (
  SELECT
    DATE_TRUNC(DATE(l.data_cadastro), MONTH) AS mes,
    i.id_cliente AS id_imobiliaria,
    REGEXP_CONTAINS(NORMALIZE_AND_CASEFOLD(IFNULL(l.origem, '')), r'alug|loca') AS is_aluguel,
    REGEXP_CONTAINS(NORMALIZE_AND_CASEFOLD(IFNULL(l.origem, '')), r'venda|compr') AS is_venda
  FROM `loft-dl-marketplace.staging.stg_union_all_crm_daily__clientes` AS l
  INNER JOIN `loft-dl-marketplace.staging.stg_union_all_crm_daily__agencias` AS a
    ON l.id_database = a.id_database AND l.id_agencia = a.id_agencia
  INNER JOIN clientes_com_site AS i
    ON a.id_imobiliaria = i.id_cliente AND a.id_database = i.id_database
  WHERE TRIM(l.veiculo_captacao) IN ('SITE IMOBILIÁRIA', 'SITE IMOBILIÃ¡RIA', 'SITE IMOBILIÁRIO', 'SITE IMOBILIÃ¡RIO')
    AND DATE(l.data_cadastro) BETWEEN '2026-01-01' AND CURRENT_DATE()
),
crm AS (
  SELECT
    mes,
    COUNTIF(is_venda AND NOT is_aluguel) AS leads_venda,
    COUNTIF(is_aluguel) AS leads_aluguel,
    COUNTIF(NOT is_aluguel AND NOT is_venda) AS leads_outros,
    COUNT(DISTINCT id_imobiliaria) AS imob_com_lead
  FROM leads
  GROUP BY mes
),
sites_pub AS (
  SELECT id_cliente, MIN(DATE(data_criacao)) AS primeiro_site
  FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
  WHERE NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
  GROUP BY id_cliente
),
sites_no_mes AS (
  -- sites publicados com a vida útil de cada um: conta no mês quem já existia e ainda não tinha sido excluído
  SELECT id_cliente, DATE(data_criacao) AS criado, DATE(data_exclusao) AS excluido
  FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
  WHERE NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
),
base AS (
  SELECT m.mes, COUNT(DISTINCT s.id_cliente) AS base_ativa
  FROM meses AS m
  INNER JOIN sites_no_mes AS s
    ON s.criado <= LAST_DAY(m.mes) AND (s.excluido IS NULL OR s.excluido >= m.mes)
  GROUP BY m.mes
),
novas AS (
  SELECT DATE_TRUNC(primeiro_site, MONTH) AS mes, COUNT(*) AS novas_imobiliarias
  FROM sites_pub
  GROUP BY mes
)
SELECT
  FORMAT_DATE('%Y-%m', m.mes) AS mes,
  IF(m.mes = DATE_TRUNC(CURRENT_DATE(), MONTH), 1, 0) AS parcial,
  IFNULL(t.dias, 0) AS dias,
  IFNULL(t.pageviews, 0) AS pageviews,
  IFNULL(t.views_busca, 0) AS views_busca,
  IFNULL(t.views_imovel, 0) AS views_imovel,
  IFNULL(t.sites_ativos_produto, 0) AS sites_ativos_produto,
  IFNULL(v.visitantes, 0) AS visitantes,
  b.base_ativa,
  IFNULL(c.imob_com_lead, 0) AS imob_com_lead,
  IFNULL(n.novas_imobiliarias, 0) AS novas_imobiliarias,
  IFNULL(c.leads_venda, 0) AS leads_venda,
  IFNULL(c.leads_aluguel, 0) AS leads_aluguel,
  IFNULL(c.leads_outros, 0) AS leads_outros,
  IFNULL(t.cliques_whatsapp, 0) AS cliques_whatsapp,
  IFNULL(t.cliques_form_imovel, 0) AS cliques_form_imovel,
  IFNULL(t.cliques_ligar, 0) AS cliques_ligar,
  IFNULL(t.cliques_agendar, 0) AS cliques_agendar,
  IFNULL(t.cliques_email, 0) AS cliques_email,
  IFNULL(t.cliques_form_contato, 0) AS cliques_form_contato,
  FORMAT_DATE('%Y-%m-%d', (SELECT MAX(ultimo_dia) FROM trafego)) AS atualizado_ate,
  FORMAT_DATETIME('%Y-%m-%d %H:%M', CURRENT_DATETIME('America/Sao_Paulo')) AS gerado_em
FROM meses AS m
LEFT JOIN trafego AS t ON t.mes = m.mes
LEFT JOIN visitantes AS v ON v.mes = m.mes
LEFT JOIN crm AS c ON c.mes = m.mes
LEFT JOIN base AS b ON b.mes = m.mes
LEFT JOIN novas AS n ON n.mes = m.mes
ORDER BY m.mes
