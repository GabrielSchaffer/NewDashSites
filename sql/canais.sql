-- Cliques de contato por canal de origem, último mês fechado
WITH ev AS (
  SELECT LOWER(TRIM(IFNULL(origem_trafego, ''))) AS origem
  FROM `loft-dl-marketplace.gold_loft_sites.sites_eventos_gtm`
  WHERE data_ref BETWEEN DATE_TRUNC(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH), MONTH)
                     AND LAST_DAY(DATE_SUB(CURRENT_DATE(), INTERVAL 1 MONTH))
    AND tipo_evento IN ('contato whatsapp', 'form lead imóvel', 'ligar', 'agendar visita', 'email', 'form de contato')
    AND NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
      OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
      OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
      OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
)
SELECT
  CASE
    WHEN origem = '' THEN 'Direto / sem origem'
    WHEN REGEXP_CONTAINS(origem, r'google-?ads|adwords|^gads$|syndicatedsearch|doubleclick|^cpc$') THEN 'Google Ads'
    WHEN REGEXP_CONTAINS(origem, r'google') THEN 'Google'
    WHEN REGEXP_CONTAINS(origem, r'chatgpt|openai|perplexity|gemini|copilot|claude') THEN 'IA'
    WHEN REGEXP_CONTAINS(origem, r'^ig$|instagram') THEN 'Instagram'
    WHEN REGEXP_CONTAINS(origem, r'^fb$|facebook|^an$') THEN 'Facebook'
    WHEN REGEXP_CONTAINS(origem, r'bing|yahoo|duckduckgo|ecosia|yandex|baidu') THEN 'Outros buscadores'
    WHEN REGEXP_CONTAINS(origem, r'youtube') THEN 'YouTube'
    WHEN REGEXP_CONTAINS(origem, r'linktr\.ee|l\.wl\.co|whatsapp|wa\.me') THEN 'Links (bio e WhatsApp)'
    ELSE 'Outros'
  END AS canal,
  COUNT(*) AS cliques
FROM ev
GROUP BY canal
ORDER BY cliques DESC
