-- Sites publicados (ativos e sem preview) por template; "Desconhecido" conta como Avançado
SELECT
  template,
  IF(STARTS_WITH(template, 'Essencial'), 'Essencial', 'Avançado') AS plano,
  COUNT(DISTINCT id_site_cms) AS sites
FROM `loft-dl-marketplace.gold_loft_sites.sites_imobiliarias`
WHERE status_site = 'ATIVO'
  AND data_exclusao IS NULL
  AND template IS NOT NULL AND template != ''
  AND NOT (hostname IS NULL OR hostname = '' OR LOWER(hostname) LIKE '%loftpreview.com.br'
    OR REGEXP_CONTAINS(LOWER(hostname), r'localhost|127\.0\.0\.1')
    OR REGEXP_CONTAINS(LOWER(hostname), r'teste|(^|[.-])test|staging|homolog')
    OR REGEXP_CONTAINS(LOWER(hostname), r'preview|vercel'))
GROUP BY template, plano
ORDER BY plano, sites DESC
