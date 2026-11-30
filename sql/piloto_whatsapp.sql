-- Cliques no WhatsApp nos 20 domínios do piloto de captura, por mês
-- (o formulário que cadastra o lead no CRM ainda está em teste em parte do piloto; por enquanto conta só o clique)
SELECT
  FORMAT_DATE('%Y-%m', DATE_TRUNC(data_ref, MONTH)) AS mes,
  IF(DATE_TRUNC(data_ref, MONTH) = DATE_TRUNC(CURRENT_DATE(), MONTH), 1, 0) AS parcial,
  COUNT(*) AS cliques_whatsapp_piloto
FROM `loft-dl-marketplace.gold_loft_sites.sites_eventos_gtm`
WHERE data_ref BETWEEN '2026-01-01' AND CURRENT_DATE()
  AND tipo_evento = 'contato whatsapp'
  AND REGEXP_REPLACE(LOWER(hostname), r'^www\.', '') IN (
    'thaisimobiliaria.com.br', 'salligareimoveis.com.br', 'wallauimoveis.com.br', 'poloaluguel.com.br', 'artigiani.com.br',
    'bellosimoveis.com.br', 'imobiliariatelesul.com.br', 'arnelimoveis.com.br', 'kzueimoveis.com.br', 'chaleimobiliaria.com.br',
    'imobiliariafarroupilha.com.br', 'imobiliarialocar.com.br', 'nilouebel.com.br', 'ribeiroimoveis.com.br', 'bonanzaimoveis.com.br',
    'imobiliariaamancio.com.br', 'bonsucessoimoveis.com.br', 'vivendaimoveis.com', 'oneconsultoriaimobiliaria.com.br', 'controleimoveis.com.br')
GROUP BY 1, 2
ORDER BY mes
