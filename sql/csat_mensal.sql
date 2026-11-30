-- CSAT respondido no CMS (escala 1 a 5), por mês; satisfeitos = notas 4 e 5
SELECT
  FORMAT_DATE('%Y-%m', DATE_TRUNC(DATE(TIMESTAMP(createdat)), MONTH)) AS mes,
  IF(DATE_TRUNC(DATE(TIMESTAMP(createdat)), MONTH) = DATE_TRUNC(CURRENT_DATE(), MONTH), 1, 0) AS parcial,
  ROUND(AVG(SAFE_CAST(rating AS INT64)), 2) AS nota_media,
  COUNT(*) AS respostas,
  COUNTIF(SAFE_CAST(rating AS INT64) >= 4) AS satisfeitos
FROM `loft-dl-marketplace.bronze_gtm_capital.csat_response`
WHERE SAFE_CAST(rating AS INT64) BETWEEN 1 AND 5
  AND DATE(TIMESTAMP(createdat)) BETWEEN '2026-01-01' AND CURRENT_DATE()
GROUP BY 1, 2
ORDER BY mes
