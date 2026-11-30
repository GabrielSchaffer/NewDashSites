# Tarefa: levar o painel Loft Sites para o projeto Node (Kubernetes / SmartDeploy)

## Contexto
O layout e as regras de cada métrica já foram validados num protótipo. A pasta `sql/` traz as 8 consultas do BigQuery, prontas e testadas.
Objetivo: este projeto Node passa a servir o mesmo painel, rodando no Kubernetes.

## Regras gerais
- Trabalhe por fases e PARE ao fim de cada uma para eu aprovar (diff + print da tela).
- Use as consultas da pasta `sql/` como estão. Não reescreva a lógica: ela foi validada. Se achar um erro, me mostre antes de mudar.
- Só leitura no BigQuery. Projeto de cobrança: `loft-data-llm-workloads`.
- Nunca coloque credencial no código: a conta de serviço vem de Secret do Kubernetes (variável `GOOGLE_APPLICATION_CREDENTIALS` ou equivalente do projeto).

## Fase 1: backend
1. Uma rota por consulta, ou uma rota `/api/dados` que devolve as 8 juntas: `mensal`, `canais`, `templates`, `base_hoje`, `csat_mensal`, `piloto_whatsapp`, `pararam_leads`, `upsell_funil`.
2. **Último resultado guardado:** as consultas NÃO rodam a cada acesso. O resultado de cada uma fica salvo (tabela no BigQuery, Redis ou arquivo em volume persistente: use o que o projeto já tiver) junto com a data e hora em que rodou.
3. **Rota POST `/api/atualizar`:** roda as 8 consultas de novo, salva o resultado e a hora, e devolve o status. É chamada só pelo botão "Rodar consultas". Bloqueie execuções simultâneas (se já estiver rodando, devolve "em andamento").
4. Registre os bytes processados de cada consulta a cada atualização (no log).

## Fase 2: frontend
Reproduza o painel com 4 abas e cabeçalho:
- **Cabeçalho:** logo da Loft, título "Painel de Dashboard · Loft Sites", "Consultas geradas em dd/mm/aaaa às hh:mm · dados até dd/mm/aaaa" (campos `gerado_em` e `atualizado_ate` da consulta `mensal`), botão "Rodar consultas" e ícones de tema claro e escuro. **O tema padrão é sempre o claro.**
- **Visão geral:**
  - Base hoje: imobiliárias ativas, sites publicados, previews e novas imobiliárias no mês (`base_hoje`, `mensal`); situação financeira; novas imobiliárias por mês.
  - Metas:
    - Templates avançados, meta 80% (`templates`: Avançado = tudo que não começa com "Essencial", inclusive "Desconhecido").
    - Cliques no WhatsApp do piloto (`piloto_whatsapp`): a meta de 70% aparece como "em teste".
    - Leads no CRM por imobiliária ativa: meta a definir.
    - Intenção de upgrade (`upsell_funil`, a linha `mes = 'Total'` traz o acumulado).
  - Últimos 3 trimestres fechados: leads no CRM, leads por imobiliária, cliques de contato, conversão e novas imobiliárias. Todos calculados a partir de `mensal`, só com meses fechados (`parcial = 0`).
  - CSAT: medidor da nota do mês e linha mês a mês (`csat_mensal`; satisfeitos = notas 4 e 5).
- **Tráfego:** pageviews por mês, views de busca x imóvel, views de detalhe por site ativo (views_imovel ÷ dias ÷ sites_ativos_produto) e cliques por canal (`canais`).
- **Leads:** cliques por tipo (WhatsApp x outros) e mês a mês por tipo, leads no CRM por mês, leads por imobiliária, divisão por interesse (venda, aluguel, outros) e a lista de imobiliárias que pararam (`pararam_leads`).
- **Portfólio:** anúncios por finalidade, imobiliárias com imóveis publicados e imobiliárias no site e no Portal Loft (`base_hoje`).

Regras de visual:
- Cores da Loft (laranja #FF6B35, fundo creme #F7F3EE, cards brancos) e fonte Inter.
- Gráficos de linha com o valor escrito em cada ponto. O mês em andamento (`parcial = 1`) aparece tracejado, com o ponto vazado.

## Fase 3: deploy
Dockerfile e manifesto no padrão do projeto (SmartDeploy). Secret da conta de serviço com acesso de leitura às tabelas: `gold_loft_sites`, `silver_loft_sites`, `silver_product_vista`, `staging`, `bronze_gtm_capital`, `gold_supply`.

## Validação
Antes do PR, rode `/api/atualizar` e compare com o protótipo (referência de 24/11/2026): ~2.528 sites publicados, ~731 previews, ~2.411 imobiliárias ativas e 17,5% dos sites no Avançado. Diferença acima de 2% → investigue antes de seguir.
