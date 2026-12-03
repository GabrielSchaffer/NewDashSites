import {
  groupedColumns,
  horizontalBars,
  legend,
  lineChart,
  quarterColumns,
  scoreGauge,
  stackedColumns,
  tipAttr,
} from './charts.js';
import {
  closedQuarters,
  crmLeads,
  csatBand,
  escapeHtml,
  financialBreakdown,
  formatDec,
  formatInt,
  formatPct,
  isPartial,
  lastClosedMonth,
  latestMonth,
  leadsPerAgency,
  monthLabel,
  monthPoints,
  num,
  previousMonth,
  share,
  sortMonths,
  stampFromMensal,
  templateGroups,
} from './metrics.js';

const ORANGE = '#FF6B35';
const ORANGE_SOFT = '#F0A07A';
const GREEN = '#147A58';
const INK = '#8E8880';
const NAVY = '#3E4C59';
const GOAL = 80;
const LISTING_GOAL = 90;

const panel = document.getElementById('panel');
const generatedAt = document.getElementById('generatedAt');
const runButton = document.getElementById('runQueries');
const runStatus = document.getElementById('runStatus');
const queryModal = document.getElementById('queryModal');
const confirmModal = document.getElementById('confirmModal');
const runOverlay = document.getElementById('runOverlay');
const QUERY_LABELS = {
  mensal: 'Métricas mensais',
  canais: 'Cliques por canal',
  templates: 'Templates',
  base_hoje: 'Sites e imobiliárias',
  csat_mensal: 'Satisfação',
  piloto_whatsapp: 'Piloto de WhatsApp',
  pararam_leads: 'Imobiliárias sem leads',
  upsell_funil: 'Intenção de upgrade',
  meta_imoveis: 'Meta de imóveis publicados',
  status_30d: 'Inadimplentes e bloqueadas há 30 dias',
};

let payload = null;
let runLocal = false;
let activeTab = 'visao';
let renderedKey = '';
let pollTimer = null;
let lastFocus = null;

function rowsOf(name) {
  const block = payload?.[name];
  if (!block || !Array.isArray(block.dados)) return null;
  return block.dados;
}

function missing(names) {
  return names.some((name) => rowsOf(name) == null);
}

function section(number, title, note, body) {
  return `<section class="section">
    <header class="section-head"><span class="num">${number}</span><div><h2>${title}</h2>${note ? `<p>${note}</p>` : ''}</div></header>
    ${body}
  </section>`;
}

function card(title, note, body, extra = '') {
  return `<article class="card"><div class="card-top"><div><h3>${title}</h3>${note ? `<p class="card-note">${note}</p>` : ''}</div>${extra}</div><div class="card-body">${body}</div></article>`;
}

function emptyCard(title, note) {
  return card(title, note, '<p class="empty">Ainda não há resultado guardado. Use Rodar consultas.</p>');
}

function formatShare(value, total) {
  const pct = share(value, total);
  if (pct == null) return '—';
  if (pct > 0 && pct < 0.5) return formatPct(pct, 1);
  return formatPct(pct, 0);
}

function deltaBadge(current, previous, { points = false, plain = false } = {}) {
  if (current == null || previous == null || !Number.isFinite(previous) || previous === 0 && !points) return '';
  const diff = points ? current - previous : ((current - previous) / previous) * 100;
  const tone = Math.abs(diff) < 0.05 ? 'flat' : diff > 0 ? 'up' : 'down';
  const abs = formatDec(Math.abs(diff), points ? 2 : 1);
  const text = tone === 'flat' && !points ? '0,0%' : `${diff > 0 ? '+' : '−'}${abs}${points ? ' p.p.' : '%'}`;
  const arrow = tone === 'up' ? '↑ ' : tone === 'down' ? '↓ ' : '';
  return `<span class="delta delta-${tone}${plain ? ' plain' : ''}">${arrow}${text}</span>`;
}

function formatMillion(value) {
  return `${(value / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
}

function formatThousand(value) {
  if (Math.abs(value) >= 1_000_000) return formatMillion(value);
  if (Math.abs(value) >= 1000) {
    return `${(value / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  }
  return formatInt(value);
}

let chartJobs = [];

function chartHost(builder) {
  const id = chartJobs.length;
  chartJobs.push(builder);
  return `<div class="chart-host" data-chart-id="${id}"></div>`;
}

function paintCharts() {
  document.querySelectorAll('.chart-host').forEach((host) => {
    const builder = chartJobs[Number(host.dataset.chartId)];
    const width = host.clientWidth;
    if (!builder || !width) return;
    host.innerHTML = builder(width);
  });
}

function pair(value, pct) {
  return `<b>${value}</b><span>${pct}</span>`;
}

function generatedMarkup(geradoEm, atualizadoAte) {
  const generated = String(geradoEm || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  const until = String(atualizadoAte || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!generated || !until) return 'Nenhuma consulta rodou ainda';
  return `Consultas geradas em <strong>${generated[3]}/${generated[2]}/${generated[1]}</strong> às <strong>${generated[4]}:${generated[5]}</strong> · dados até <strong>${until[3]}/${until[2]}/${until[1]}</strong>`;
}

function rangeLabel(rows) {
  const sorted = sortMonths(rows);
  if (!sorted.length) return '';
  return `${monthLabel(sorted[0].mes)} – ${monthLabel(sorted[sorted.length - 1].mes)}`;
}

const CARD_QUERIES = {
  'Imobiliárias ativas': 'base_hoje',
  'Sites publicados': 'base_hoje',
  'Sites em preview': 'base_hoje',
  'Novas imobiliárias no mês': 'mensal',
  'Situação financeira': 'base_hoje,status_30d',
  'No site e no portal': 'status_30d',
  'Novas imobiliárias por mês': 'mensal',
  'Meta de templates avançados': 'templates',
  'Leads entregues no CRM': 'mensal',
  'Leads por imobiliária ativa': 'mensal',
  'Oportunidades (cliques de contato)': 'mensal',
  'Conversão visitante → contato': 'mensal',
  'Novas imobiliárias': 'mensal',
  Pageviews: 'mensal',
  'Nota do mês': 'csat_mensal',
  'Nota de satisfação mês a mês': 'csat_mensal',
  'Pageviews por mês': 'mensal',
  'Views de busca e de imóvel': 'mensal',
  'Cliques por canal': 'canais',
  'Cliques por tipo': 'mensal',
  'Cliques por tipo mês a mês': 'mensal',
  'Leads no CRM por mês': 'mensal',
  'Divisão por interesse': 'mensal',
  'Imobiliárias sem leads, por status': 'pararam_leads',
  'Portfólio publicado nos sites': 'base_hoje',
  'Imobiliárias com imóveis publicados': 'base_hoje',
  'Imobiliárias no site e também no Portal Loft': 'base_hoje',
};

function attachQueryButtons(root) {
  root.querySelectorAll('article.card').forEach((article) => {
    const title = article.dataset.title || article.querySelector('h3')?.textContent.trim() || '';
    const queries = article.dataset.queries || CARD_QUERIES[title];
    if (!queries || article.querySelector(':scope > .card-query')) return;
    article.insertAdjacentHTML('beforeend', `<div class="card-query"><button type="button" class="ver-query" data-queries="${escapeHtml(queries)}" data-title="${escapeHtml(title)}">ver query</button></div>`);
  });
}

function calcBox(items) {
  const blocks = items.map((item) => `<div class="calc-item"><strong>${escapeHtml(item.title)}</strong><p>${item.text}</p></div>`).join('');
  return `<details class="calc"><summary>Como cada métrica é calculada</summary><div class="calc-list">${blocks}</div></details>`;
}

function renderVisao() {
  const base = rowsOf('base_hoje')?.[0] || null;
  const mensal = rowsOf('mensal');
  const finance = financialBreakdown(base);
  const templates = rowsOf('templates');
  const quarters = mensal ? closedQuarters(mensal) : [];

  return [
    section(1, 'Como está a base hoje?', 'Sites no CMS e situação das imobiliárias', `
      <div class="grid-5">${baseKpis(base, mensal)}${portalKpi()}</div>
      <div class="grid-2 wide-right mt">${financeCard(finance)}${newAgenciesChart(mensal)}</div>`),
    section(2, 'Estamos batendo as metas?', 'Metas de produto 2026', `
      <div class="stack goals">${templateGoal(templates)}${publishingGoal()}</div>`),
    section(3, 'Como evoluíram os resultados?', 'Últimos 3 trimestres fechados', `<div class="grid-5">${quarterCards(quarters)}</div>`),
    section(4, 'As imobiliárias estão satisfeitas?', 'CSAT respondido no CMS · escala de 1 a 5', `<div class="grid-2">${csatGauge()}${csatLine()}</div>`),
    calcBox([
      { title: 'Base hoje', text: 'Imobiliárias ativas, sites publicados e previews são a situação atual. A variação de novas imobiliárias compara o último mês fechado com o anterior.', queries: 'base_hoje,mensal' },
      { title: 'No site e no portal', text: 'Imobiliárias que continuam na base, com ao menos um imóvel no site e um anúncio no portal. O percentual é sobre quem continua na base, depois de tirar quem está fora de Regular hoje e tem boleto vencido há 30 dias ou mais, ainda sem pagamento.', queries: 'status_30d' },
      { title: 'Inadimplentes e bloqueadas há 30 dias', text: 'Linha abaixo das barras de situação financeira. São as imobiliárias ativas fora de Regular hoje com boleto vencido há 30 dias ou mais, ainda sem pagamento. Boletos cancelados, estornados, baixados ou substituídos não entram.', queries: 'status_30d' },
      { title: 'Templates avançados', text: 'Avançado é todo template que não começa com Essencial. Desconhecido entra como Avançado 03. A meta é 80%.', queries: 'templates' },
      { title: 'Meta de imóveis publicados', text: 'Imobiliárias ativas no CMS (com site publicado, sem excluídos e sem previews) que têm ao menos um imóvel de venda ou locação no site, sobre o total de ativas. A meta é 90%.', queries: 'meta_imoveis' },
      { title: 'Conversão do trimestre', text: 'Cliques de contato ÷ visitantes do trimestre.', queries: 'mensal' },
      { title: 'CSAT', text: 'Nota média de 1 a 5. Satisfeitos são as notas 4 e 5.', queries: 'csat_mensal' },    ]),
  ].join('');
}

function baseKpis(base, mensal) {
  if (!base || !mensal) {
    return ['Imobiliárias ativas', 'Sites publicados', 'Sites em preview', 'Novas imobiliárias no mês']
      .map((title) => emptyCard(title, '')).join('');
  }
  const closed = lastClosedMonth(mensal);
  const before = previousMonth(mensal, closed);
  const partial = latestMonth(mensal);
  const novasNow = partial && isPartial(partial) ? num(partial.novas_imobiliarias) : null;
  return `
    <article class="card kpi"><h3>Imobiliárias ativas</h3><div class="kpi-value"><strong>${formatInt(base.imobiliarias_ativas)}</strong></div><p class="kpi-foot">com pelo menos 1 site publicado</p></article>
    <article class="card kpi"><h3>Sites publicados</h3><div class="kpi-value"><strong>${formatInt(base.sites_publicados)}</strong></div><p class="kpi-foot">no ar, com domínio próprio</p></article>
    <article class="card kpi"><h3>Sites em preview</h3><div class="kpi-value"><strong>${formatInt(base.previews)}</strong></div><p class="kpi-foot">em configuração, ainda não publicados</p></article>
    <article class="card kpi"><h3>Novas imobiliárias no mês</h3><div class="kpi-value"><strong>${formatInt(closed?.novas_imobiliarias)}</strong>${deltaBadge(num(closed?.novas_imobiliarias), before ? num(before.novas_imobiliarias) : null, { plain: true })}</div><p class="kpi-foot">${escapeHtml(monthLabel(closed?.mes || ''))} vs mês anterior${novasNow != null ? ` · <b>${formatInt(novasNow)}</b> até agora em ${escapeHtml(monthLabel(partial.mes))}` : ''}</p></article>`;
}

function portalKpi() {
  const title = 'Imobiliárias no Portal Loft';
  const row = rowsOf('status_30d')?.[0];
  if (!row) return emptyCard(title, 'Imóvel no site e anúncio no portal');
  const kept = num(row.base_em_dia);
  const onBoth = num(row.em_dia_site_e_portal);
  const pct = row.pct_site_e_portal != null ? num(row.pct_site_e_portal) : share(onBoth, kept);
  return `<article class="card kpi"><h3>${title}</h3><div class="kpi-value"><strong>${formatInt(onBoth)}</strong></div><p class="kpi-foot"><b>${formatPct(pct)}</b> das ${formatInt(kept)}  que estão com status Regular na base.</p></article>`;
}

function financeCard(finance) {
  if (!finance) return emptyCard('Situação financeira', 'Imobiliárias ativas com site');
  const rows = [
    { label: 'Regular', value: finance.regular, color: ORANGE },
    { label: 'Inadimplente', value: finance.inadimplente, color: '#E24B3B' },
    { label: 'Bloqueado', value: finance.bloqueado, color: '#E7A090' },
  ];
  const total = rows.reduce((sum, row) => sum + num(row.value), 0);
  return card('Situação financeira', `${formatInt(finance.ativas ?? total)} imobiliárias ativas com site`, `
    ${horizontalBars(rows.map((row) => ({
      ...row,
      valueHtml: pair(formatInt(row.value), formatShare(row.value, finance.ativas)),
    })), { thick: true, max: finance.ativas || total })}
    ${overdueLine()}`);
}

function overdueLine() {
  const row = rowsOf('status_30d')?.[0];
  if (!row) return '';
  const delinquent = num(row.removidas_inadimplente);
  const blocked = num(row.removidas_bloqueado);
  const other = Math.max(num(row.removidas_30d) - delinquent - blocked, 0);
  const extra = other > 0 ? ` · Outro status <b>${formatInt(other)}</b>` : '';
  return `<p class="finance-cut">Há 30 dias ou mais, com boleto vencido e sem pagamento · Inadimplente <b>${formatInt(delinquent)}</b> · Bloqueado <b>${formatInt(blocked)}</b>${extra}</p>`;
}

function newAgenciesChart(mensal) {
  if (!mensal) return emptyCard('Novas imobiliárias por mês', '');
  return card('Novas imobiliárias por mês', `Primeiro site publicado no mês · ${rangeLabel(mensal)}`, chartHost((width) => lineChart([{
    name: 'Novas',
    color: ORANGE,
    points: monthPoints(mensal, (row) => num(row.novas_imobiliarias)),
  }], { width, height: 210, format: formatInt })));
}

function templateGoal(rows) {
  if (!rows) return emptyCard('Meta de templates avançados', 'Levar 80% da base de sites para Avançado 01, 02 ou 03');
  const groups = templateGroups(rows);
  const onTrack = groups.pct != null && groups.pct >= GOAL;
  const goalSites = Math.ceil((GOAL / 100) * groups.total);
  const missingSites = Math.max(goalSites - groups.advanced, 0);
  const walked = groups.pct == null ? 0 : (groups.pct / GOAL) * 100;
  const advancedRows = ['Avançado 01', 'Avançado 02', 'Avançado 03'].map((label, index) => ({
    label,
    value: groups.buckets[label],
    color: [ORANGE, '#FFB088', '#F6D2C2'][index],
    valueHtml: pair(formatInt(groups.buckets[label]), `· ${formatPct(share(groups.buckets[label], groups.total))}`),
  }));
  const essencialRows = ['Essencial 02', 'Essencial 03', 'Essencial 01'].map((label, index) => ({
    label,
    value: groups.buckets[label],
    color: ['#4E4944', '#A8A29A', '#D5D0C8'][index],
    valueHtml: pair(formatInt(groups.buckets[label]), `· ${formatPct(share(groups.buckets[label], groups.total))}`),
  }));
  return `<article class="card">
    <div class="badge-row"><div><h3>Meta de templates avançados</h3><p class="card-note">Levar 80% da base de sites para Avançado 01, 02 ou 03</p></div><span class="pill ${onTrack ? 'pill-ok' : 'pill-risk'}">${onTrack ? 'Na meta' : 'Em risco'}</span></div>
    <div class="goal-head" style="margin-top:16px">
      <div><div class="goal-kicker">Em avançados hoje</div><strong>${formatPct(groups.pct)}</strong><em><b>${formatInt(groups.advanced)}</b> de ${formatInt(groups.total)} sites</em></div>
      <div class="side"><div class="goal-kicker">Meta</div><strong>${GOAL}%</strong><em>${formatInt(goalSites)} sites</em></div>
    </div>
    <div class="track"><span style="width:${Math.min(groups.pct || 0, 100).toFixed(1)}%"></span><i class="tick" style="left:80%"></i></div>
    <div class="goal-meta"><span><b>${formatPct(Math.min(walked, 100), 0)}</b> do caminho até a meta</span><span>faltam <b>${formatInt(missingSites)}</b> sites</span></div>
    <div class="group-label"><span>Avançado</span><span>${formatInt(groups.advanced)} · ${formatPct(share(groups.advanced, groups.total))}</span></div>
    ${horizontalBars(advancedRows, { max: Math.max(...Object.values(groups.buckets), 1), slim: true })}
    <div class="group-label"><span>Essencial</span><span>${formatInt(groups.essencial)} · ${formatPct(share(groups.essencial, groups.total))}</span></div>
    ${horizontalBars(essencialRows, { max: Math.max(...Object.values(groups.buckets), 1), slim: true })}
  </article>`;
}

function publishingGoal() {
  const title = 'Meta de imóveis publicados';
  const note = 'Levar 90% das imobiliárias ativas a ter ao menos 1 imóvel publicado no site';
  const goal = rowsOf('meta_imoveis')?.[0];
  if (!goal) {
    return `<article class="card" data-queries="meta_imoveis" data-title="${title}">
      <h3>${title}</h3><p class="card-note">${note}</p>
      <div class="card-body"><p class="empty">Ainda não há resultado desta consulta. Use Rodar consultas.</p></div>
    </article>`;
  }
  const withListings = num(goal.com_imovel_publicado);
  const without = num(goal.sem_imovel_publicado);
  const universe = num(goal.imobiliarias_ativas);
  const target = LISTING_GOAL;
  const goalAgencies = Math.ceil((target / 100) * universe);
  const pct = goal.pct_atingido != null ? num(goal.pct_atingido) : share(withListings, universe);
  const onTrack = pct != null && pct >= target;
  const figure = (label, value, color) => `<div class="fin-figure" style="--tone:${color}"${tipAttr(label, [
    { name: 'Imobiliárias', color, value: formatInt(value) },
    { name: 'Parte da base', value: formatShare(value, universe) },
  ])}>
    <span class="fin-name"><i></i>${label}</span>
    <strong>${formatInt(value)}</strong>
  </div>`;
  return `<article class="card" data-queries="meta_imoveis" data-title="${title}">
    <div class="badge-row"><div><h3>${title}</h3><p class="card-note">${note}</p></div><span class="pill ${onTrack ? 'pill-ok' : 'pill-risk'}">${onTrack ? 'Na meta' : 'Em risco'}</span></div>
    <div class="goal-head" style="margin-top:16px">
      <div><div class="goal-kicker">Com imóvel publicado hoje</div><strong>${formatPct(pct)}</strong><em>das imobiliárias ativas</em></div>
      <div class="side"><div class="goal-kicker">Meta</div><strong>${target}%</strong><em>${formatInt(goalAgencies)} imobiliárias</em></div>
    </div>
    <div class="track"><span style="width:${Math.min(pct || 0, 100).toFixed(1)}%"></span><i class="tick" style="left:${target}%"></i></div>
    <div class="fin-figures goal-figures">
      ${figure('Com imóvel publicado', withListings, ORANGE)}
      ${figure('Sem imóvel publicado', without, '#A8A29A')}
    </div>
  </article>`;
}

function quarterCards(quarters) {
  if (quarters.length < 2) return emptyCard('Trimestres', 'Ainda não há dois trimestres fechados.');
  const last = quarters.at(-1);
  const prev = quarters.at(-2);
  const specs = [
    { title: 'Leads entregues no CRM', foot: 'Veículo “Site Imobiliária”', value: last.leads, previous: prev.leads, pick: (quarter) => quarter.leads, format: formatInt },
    { title: 'Oportunidades (cliques de contato)', foot: 'Todos os botões de contato', value: last.clicks, previous: prev.clicks, pick: (quarter) => quarter.clicks, format: formatInt },
    { title: 'Conversão visitante → contato', foot: 'Cliques ÷ visitantes', value: last.conversion, previous: prev.conversion, pick: (quarter) => quarter.conversion, format: (value) => formatPct(value), points: true },
    { title: 'Pageviews', foot: 'Todas as páginas dos sites', value: last.pageviews, previous: prev.pageviews, pick: (quarter) => quarter.pageviews, format: formatMillion },
    { title: 'Novas imobiliárias', foot: 'Primeiro site publicado', value: last.novas, previous: prev.novas, pick: (quarter) => quarter.novas, format: formatInt },
  ];
  return specs.map((spec) => `<article class="card q-card">
    <h3>${spec.title}</h3>
    <div class="kpi-value"><strong class="hero">${spec.format(spec.value)}</strong>${deltaBadge(spec.value, spec.previous, { points: spec.points })}</div>
    ${quarterColumns(quarters, spec.pick, spec.format)}
    <div class="q-foot"><span>Comparado a <strong>${escapeHtml(prev.short)}</strong></span><span>${spec.foot}</span></div>
  </article>`).join('');
}

function csatGauge() {
  const rows = rowsOf('csat_mensal');
  if (!rows) return emptyCard('Nota do mês', '');
  const last = latestMonth(rows);
  if (!last) return card('Nota do mês', '', '<p class="empty">Sem respostas de CSAT.</p>');
  const score = num(last.nota_media);
  return `<article class="card" data-queries="csat_mensal" data-title="Nota do mês">
    <h3>${escapeHtml(monthLabel(last.mes))}</h3>
    <p class="card-note">${isPartial(last) ? 'Mês em andamento · ' : ''}${escapeHtml(csatBand(score))}</p>
    ${scoreGauge(score, formatDec(score, 1))}
    <p class="gauge-foot"><b>${formatPct(share(last.satisfeitos, last.respostas), 0)}</b> satisfeitos · ${formatInt(last.respostas)} respostas</p>
  </article>`;
}

function csatLine() {
  const rows = rowsOf('csat_mensal');
  if (!rows) return emptyCard('Nota de satisfação mês a mês', 'Nota média · % satisfeitos = notas 4 e 5');
  return card('Nota de satisfação mês a mês', 'Nota média · % satisfeitos = notas 4 e 5', chartHost((width) => lineChart([{
    name: 'Nota',
    color: ORANGE,
    points: monthPoints(rows, (row) => num(row.nota_media)),
  }], { width, height: 210, format: (value) => formatDec(value, 1) })));
}

function renderTrafego() {
  const mensal = rowsOf('mensal');
  return [
    section(1, 'Quanta gente chega nos sites?', `Todas as páginas · ${mensal ? rangeLabel(mensal) : ''}`, pageviewCard(mensal)),
    section(2, 'O visitante busca e chega no imóvel?', 'Etapas do funil dentro do site', viewsCard(mensal)),
    section(3, 'Qual canal gera contato?', 'Origem do tráfego de quem clicou para falar com a imobiliária', channelCard()),
    calcBox([
      { title: 'Pageviews e views', text: 'Pageviews, views de busca e views de imóvel vêm da consulta mensal. O mês em andamento fica tracejado ou mais claro.', queries: 'mensal' },
      { title: 'Cliques por canal', text: 'Cliques de contato do último mês fechado, por origem.', queries: 'canais' },
    ]),
  ].join('');
}

function pageviewCard(mensal) {
  if (!mensal) return emptyCard('Pageviews por mês', 'Todas as páginas dos sites');
  const last = latestMonth(mensal);
  const note = last && isPartial(last) ? `<p class="chart-foot">${escapeHtml(monthLabel(last.mes))} parcial (dado mais recente disponível).</p>` : '';
  return card('Pageviews por mês', 'Todas as páginas dos sites', `${chartHost((width) => lineChart([{
    name: 'Pageviews', color: ORANGE, points: monthPoints(mensal, (row) => num(row.pageviews)),
  }], { width, height: 228, format: formatMillion }))}${note}`);
}

function viewsCard(mensal) {
  if (!mensal) return emptyCard('Views de busca e de imóvel', '');
  const months = sortMonths(mensal);
  return card(
    'Views de busca e de imóvel',
    `Mês a mês · ${rangeLabel(mensal)}`,
    chartHost((width) => groupedColumns(
      months.map((row) => ({ label: monthLabel(row.mes), partial: isPartial(row) })),
      [
        { name: '/busca', color: ORANGE, values: months.map((row) => num(row.views_busca)) },
        { name: '/imóvel', color: GREEN, values: months.map((row) => num(row.views_imovel)) },
      ],
      { width, height: 280, format: (value) => (Math.abs(value) >= 1_000_000
        ? `${(value / 1_000_000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mi`
        : formatThousand(value)) },
    )),
    legend([{ name: '/busca', color: ORANGE }, { name: '/imóvel', color: GREEN }]),
  );
}

function channelCard() {
  const rows = rowsOf('canais');
  if (!rows) return emptyCard('Cliques por canal', 'Cliques de contato de cada origem de tráfego · último mês fechado');
  const total = rows.reduce((sum, row) => sum + num(row.cliques), 0);
  return card('Cliques por canal', 'Cliques de contato de cada origem de tráfego · último mês fechado', `<div class="channel-list">${horizontalBars(rows.map((row) => ({
    label: row.canal,
    value: num(row.cliques),
    color: ORANGE,
    valueHtml: pair(formatInt(row.cliques), formatPct(share(row.cliques, total))),
  })), { wide: true })}</div>`);
}

function renderLeads() {
  const mensal = rowsOf('mensal');
  return [
    section(1, 'Por onde o visitante entra em contato?', 'Botões de contato clicados nos sites', `
      ${clickMix(mensal)}
      <div class="mt">${clickStack(mensal)}</div>`),
    section(2, 'Quantos leads chegam no CRM?', 'Leads cadastrados com veículo “Site Imobiliária”', `
      <div class="grid-2">${crmLine(mensal)}${rateLine(mensal)}</div>
      <div class="mt">${interestChart(mensal)}</div>`),
    section(3, 'Quem parou de receber leads?', 'Imobiliárias sem leads no último mês fechado e no mês atual', stoppedTable()),
    calcBox([
      { title: 'Cliques por tipo', text: 'WhatsApp contra a soma dos outros botões. O destaque é o mês em andamento. As barras empilham os tipos em cada mês.', queries: 'mensal' },
      { title: 'Leads e interesse', text: 'Compra é o lead marcado como venda. Aluguel e outros saem da mesma consulta. O texto acima do gráfico usa o último mês fechado.', queries: 'mensal' },
      { title: 'Imobiliárias sem leads, por status', text: 'Tinham lead em pelo menos 2 dos 3 meses anteriores e nenhum desde o início do último mês fechado. A contagem separa pela situação financeira de hoje.', queries: 'pararam_leads' },
    ]),
  ].join('');
}

function clickMix(mensal) {
  if (!mensal) return emptyCard('Cliques por tipo', '');
  const current = latestMonth(mensal);
  const whatsapp = num(current?.cliques_whatsapp);
  const form = num(current?.cliques_form_imovel);
  const call = num(current?.cliques_ligar);
  const visit = num(current?.cliques_agendar);
  const email = num(current?.cliques_email);
  const contact = num(current?.cliques_form_contato);
  const others = form + call + visit + email + contact;
  const total = whatsapp + others;
  const details = [
    { label: 'Form imóvel', value: form, color: '#F08A62' },
    { label: 'Ligar', value: call, color: '#E7A07A' },
    { label: 'Agendar visita', value: visit, color: '#F3C2A4' },
    { label: 'E-mail', value: email, color: '#F6D7C4' },
    { label: 'Form contato', value: contact, color: '#F8E6DA' },
  ];
  return card(
    'Cliques por tipo',
    `Botão de contato clicado · ${monthLabel(current?.mes || '')}${current && isPartial(current) ? ' (parcial)' : ''}`,
    `<div class="split-stats">
      <div>
        <div class="split-label"><i class="swatch" style="background:${ORANGE}"></i>WhatsApp</div>
        <div class="split-figure"><strong>${formatPct(share(whatsapp, total))}</strong><em>${formatInt(whatsapp)} cliques</em></div>
      </div>
      <div class="split-side">
        <div class="split-label" style="justify-content:flex-end"><i class="swatch" style="background:#F6D7C4"></i>Outros canais</div>
        <div class="split-figure"><strong>${formatPct(share(others, total))}</strong><em>${formatInt(others)} cliques</em></div>
      </div>
    </div>
    <div class="thin-split"><span style="width:${share(whatsapp, total) || 0}%;background:${ORANGE}"></span>${details.map((item) => `<span style="width:${share(item.value, total) || 0}%;background:${item.color}"></span>`).join('')}</div>
    <div class="group-label"><span>Outros canais · detalhe</span></div>
    ${horizontalBars(details.map((item) => ({ ...item, valueHtml: pair(formatInt(item.value), formatPct(share(item.value, total))) })))}`,
  );
}

function clickStack(mensal) {
  if (!mensal) return emptyCard('Cliques por tipo mês a mês', '');
  const months = sortMonths(mensal);
  const series = [
    { name: 'WhatsApp', color: ORANGE, values: months.map((row) => num(row.cliques_whatsapp)) },
    { name: 'Form imóvel', color: GREEN, values: months.map((row) => num(row.cliques_form_imovel)) },
    { name: 'Ligar', color: NAVY, values: months.map((row) => num(row.cliques_ligar)) },
    { name: 'Agendar visita', color: ORANGE_SOFT, values: months.map((row) => num(row.cliques_agendar)) },
    { name: 'E-mail', color: '#C8C2BA', values: months.map((row) => num(row.cliques_email)) },
    { name: 'Form contato', color: '#F6D7C4', values: months.map((row) => num(row.cliques_form_contato)) },
  ];
  return card(
    'Cliques por tipo mês a mês',
    `Total de cliques de contato · ${rangeLabel(mensal)}`,
    chartHost((width) => stackedColumns(months.map((row) => ({ label: monthLabel(row.mes), partial: isPartial(row) })), series, { width, height: 270, format: formatThousand })),
    legend(series.map((item) => ({ name: item.name, color: item.color }))),
  );
}

function crmLine(mensal) {
  if (!mensal) return emptyCard('Leads no CRM por mês', 'Total cadastrado no CRM');
  return card('Leads no CRM por mês', 'Total cadastrado no CRM', chartHost((width) => lineChart([{
    name: 'Leads', color: ORANGE, points: monthPoints(mensal, crmLeads),
  }], { width, height: 210, format: formatInt })));
}

function rateLine(mensal) {
  if (!mensal) return emptyCard('Leads por imobiliária ativa', 'North Star · leads ÷ imobiliárias ativas no mês');
  return card('Leads por imobiliária ativa', 'North Star · leads ÷ imobiliárias ativas no mês', chartHost((width) => lineChart([{
    name: 'Leads por imobiliária', color: ORANGE, points: monthPoints(mensal, leadsPerAgency),
  }], { width, height: 210, format: (value) => formatDec(value, 2) })));
}

function interestChart(mensal) {
  if (!mensal) return emptyCard('Divisão por interesse', '');
  const closed = lastClosedMonth(mensal);
  const venda = num(closed?.leads_venda);
  const aluguel = num(closed?.leads_aluguel);
  const outros = num(closed?.leads_outros);
  const total = venda + aluguel + outros;
  const note = closed
    ? `${monthLabel(closed.mes)}: Compra ${formatInt(venda)} (${formatPct(share(venda, total))}) · Aluguel ${formatInt(aluguel)} (${formatPct(share(aluguel, total))}) · Outros ${formatInt(outros)} (${formatPct(share(outros, total))})`
    : '';
  const series = [
    { name: 'Compra', color: ORANGE, points: monthPoints(mensal, (row) => num(row.leads_venda)) },
    { name: 'Aluguel', color: GREEN, points: monthPoints(mensal, (row) => num(row.leads_aluguel)) },
    { name: 'Outros', color: INK, points: monthPoints(mensal, (row) => num(row.leads_outros)) },
  ];
  return card('Divisão por interesse', note, chartHost((width) => lineChart(series, { width, height: 268, format: formatInt })), legend(series.map((item) => ({
    name: item.name === 'Outros' ? 'Outros (sem origem)' : item.name,
    color: item.color,
  }))));
}

function stoppedTable() {
  const rows = rowsOf('pararam_leads');
  const title = 'Imobiliárias sem leads, por status';
  const closed = lastClosedMonth(rowsOf('mensal') || []);
  const note = closed
    ? `Recebiam leads e não receberam nenhum desde o início de ${escapeHtml(monthLabel(closed.mes))}`
    : 'Recebiam leads e não receberam nenhum desde o início do último mês fechado';
  if (!rows) return emptyCard(title, note);
  const groups = STOPPED_STATUSES.map((status) => ({
    ...status,
    count: rows.filter((row) => stoppedStatus(row.status_financeiro) === status.label).length,
  })).filter((group) => group.count > 0 || group.label !== 'Sem status');
  const tiles = groups.map((group) => `<div class="status-tile" style="--tone:${group.color}"${tipAttr(group.label, [
    { name: 'Imobiliárias sem leads', color: group.color, value: formatInt(group.count) },
  ])}>
    <span class="status-name"><i></i>${escapeHtml(group.label)}</span>
    <strong>${formatInt(group.count)}</strong>
    <span class="status-foot">imobiliárias</span>
  </div>`).join('');
  const body = rows.map((row) => `<tr>
    <td>${escapeHtml(row.imobiliaria || '—')}</td>
    <td>${formatDec(row.media_mensal, 1)}</td>
    <td>${formatDay(row.ultimo_lead)}</td>
    <td>${escapeHtml(stoppedStatus(row.status_financeiro))}</td>
  </tr>`).join('');
  return `<article class="card">
    <h3>${title}</h3>
    <p class="card-note">${note}</p>
    ${rows.length ? `<div class="status-tiles">${tiles}</div>` : '<p class="empty">Nenhuma imobiliária entrou nesse recorte.</p>'}
    ${rows.length ? `<details class="stopped-list"><summary>Ver lista de imobiliárias</summary>
      <div class="table-wrap"><table>
        <thead><tr><th>Imobiliária</th><th>Média/mês antes</th><th>Último lead</th><th>Status</th></tr></thead>
        <tbody>${body}</tbody>
      </table></div>
    </details>` : ''}
  </article>`;
}

const STOPPED_STATUSES = [
  { label: 'Regular', color: ORANGE },
  { label: 'Inadimplente', color: '#E24B3B' },
  { label: 'Bloqueado', color: '#E7A090' },
  { label: 'Sem status', color: '#C8C2BA' },
];

function stoppedStatus(value) {
  if (value == null || value === '') return 'Sem status';
  if (value === 'Regular') return 'Regular';
  return /bloq/i.test(value) ? 'Bloqueado' : 'Inadimplente';
}

function formatDay(iso) {
  const match = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '—';
}

function renderPortfolio() {
  const base = rowsOf('base_hoje')?.[0] || null;
  return [
    section(1, 'O portfólio está no ar?', '', `<div class="grid-2">${adsCard(base)}${publishedCard(base)}</div>`),
    section(2, 'As imobiliárias também anunciam no Portal Loft?', '', portalCard(base)),
    calcBox([
      { title: 'Anúncios por finalidade', text: 'Soma de anúncios de venda e de locação. Um imóvel nas duas finalidades conta duas vezes.', queries: 'base_hoje' },
      { title: 'Imóveis publicados', text: 'Imobiliárias com o site contratado e ao menos um imóvel de venda ou locação no ar, sobre o total dessa base.', queries: 'base_hoje' },
      { title: 'Portal Loft', text: 'Imobiliárias com site que têm ao menos um anúncio publicado no portal, sobre as imobiliárias ativas.', queries: 'base_hoje' },
    ]),
  ].join('');
}

function adsCard(base) {
  if (!base) return emptyCard('Portfólio publicado nos sites', 'Venda e locação');
  const venda = num(base.anuncios_venda);
  const locacao = num(base.anuncios_locacao);
  const total = venda + locacao;
  return card('Portfólio publicado nos sites', 'Venda e locação', `
    <div class="hero-line"><strong class="hero">${formatInt(total)}</strong><span>anúncios por finalidade (venda + locação)</span></div>
    <div class="thin-split" style="margin:14px 0 8px"><span style="width:${share(venda, total) || 0}%;background:${ORANGE}"></span><span style="width:${share(locacao, total) || 0}%;background:${GREEN}"></span></div>
    <div class="legend inline"><span><i style="background:${ORANGE}"></i>Venda <b>${formatInt(venda)}</b> ${formatPct(share(venda, total))}</span><span><i style="background:${GREEN}"></i>Locação <b>${formatInt(locacao)}</b> ${formatPct(share(locacao, total))}</span></div>
    <p class="prose">Um imóvel à venda e para alugar conta nas duas finalidades.</p>`);
}

function publishedCard(base) {
  if (!base) return emptyCard('Imobiliárias com imóveis publicados', 'Referência de 100% da base publicando');
  const withListings = num(base.imobiliarias_com_publicados);
  const universe = num(base.imobiliarias_base_portfolio);
  const pct = share(withListings, universe);
  const missingSites = Math.max(universe - withListings, 0);
  return card('Imobiliárias com imóveis publicados', 'Referência de 100% da base publicando', `
    <div class="hero-line"><strong class="hero">${formatPct(pct)}</strong><span><b>${formatInt(withListings)}</b> de ${formatInt(universe)} imobiliárias</span></div>
    <div class="track"><span style="width:${Math.min(pct || 0, 100).toFixed(1)}%"></span><i class="tick" style="left:100%"></i></div>
    <p class="kpi-foot">faltam <b>${formatInt(missingSites)}</b> imobiliárias sem imóvel publicado</p>`);
}

function portalCard(base) {
  if (!base) return emptyCard('Imobiliárias no site e também no Portal Loft', '');
  const ativas = num(base.imobiliarias_ativas);
  const portal = num(base.imobiliarias_no_portal);
  const pct = share(portal, ativas);
  return card('Imobiliárias no site e também no Portal Loft', '', `
    <div class="hero-line"><strong class="hero">${formatPct(pct)}</strong><span><b>${formatInt(portal)}</b> de ${formatInt(ativas)} imobiliárias com site têm ao menos 1 anúncio publicado no portal</span></div>
    <div class="track"><span style="width:${Math.min(pct || 0, 100).toFixed(1)}%"></span></div>`);
}

const RENDERERS = { visao: renderVisao, trafego: renderTrafego, leads: renderLeads, portfolio: renderPortfolio };

function render() {
  chartJobs = [];
  const mensal = rowsOf('mensal');
  const stamp = stampFromMensal(mensal || []);
  generatedAt.innerHTML = stamp ? generatedMarkup(stamp.geradoEm, stamp.atualizadoAte) : 'Nenhuma consulta rodou ainda';
  panel.innerHTML = RENDERERS[activeTab]();
  attachQueryButtons(panel);
  paintCharts();
  document.querySelectorAll('.tabs button').forEach((button) => {
    button.setAttribute('aria-selected', button.dataset.tab === activeTab ? 'true' : 'false');
  });
}

function setStatus(message, isError = false) {
  runStatus.hidden = !message;
  runStatus.textContent = message || '';
  runStatus.classList.toggle('is-error', isError);
}

function setRunning(running) {
  runButton.disabled = running;
  runButton.textContent = running ? 'Em andamento' : 'Rodar consultas';
}

function queryOrder() {
  const live = payload?.andamento?.consultas;
  if (Array.isArray(live) && live.length) return live;
  return Object.keys(payload?.sql || {});
}

function releaseScroll() {
  if (queryModal.hidden && confirmModal.hidden && runOverlay.hidden) {
    document.body.classList.remove('modal-open');
  }
}

const RUN_TICK = {
  done: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 9.5 17 19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path></svg>',
  fail: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg>',
};

function stepMarkup(name, state) {
  return `<li class="run-step is-${state}"><span class="run-tick" aria-hidden="true">${RUN_TICK[state] || ''}</span><span>${escapeHtml(QUERY_LABELS[name] || name)}</span></li>`;
}

function paintRun(andamento = payload?.andamento) {
  if (runOverlay.dataset.state === 'done' || runOverlay.dataset.state === 'error') return;
  const names = queryOrder();
  const done = new Set(andamento?.concluidas || []);
  const current = andamento?.atual || names.find((name) => !done.has(name)) || null;
  document.getElementById('runTitle').textContent = 'Rodando as consultas';
  document.getElementById('runNote').textContent = names.length
    ? `${done.size} de ${names.length} concluídas`
    : 'Pode levar alguns minutos.';
  document.getElementById('runClose').hidden = true;
  document.getElementById('runSteps').innerHTML = names.map((name) => stepMarkup(
    name,
    done.has(name) ? 'done' : name === current ? 'run' : 'wait',
  )).join('');
}

function openRunOverlay() {
  runOverlay.hidden = false;
  runOverlay.dataset.state = 'running';
  document.body.classList.add('modal-open');
  paintRun();
}

function closeRunOverlay() {
  runOverlay.hidden = true;
  runOverlay.dataset.state = '';
  releaseScroll();
}

function finishRun(ok, failedName, message) {
  const names = queryOrder();
  const failedAt = names.indexOf(failedName);
  runOverlay.dataset.state = ok ? 'done' : 'error';
  document.getElementById('runTitle').textContent = ok ? 'Consultas atualizadas' : 'Não deu para atualizar';
  document.getElementById('runNote').textContent = ok ? 'Os números da tela já estão novos.' : (message || '');
  document.getElementById('runClose').hidden = ok;
  document.getElementById('runSteps').innerHTML = names.map((name, index) => {
    let state = 'done';
    if (!ok) state = index < failedAt ? 'done' : index === failedAt ? 'fail' : 'wait';
    return stepMarkup(name, state);
  }).join('');
}

function ensureRunPoll() {
  if (pollTimer) return;
  pollTimer = setInterval(() => {
    load().catch((error) => setStatus(error.message, true));
  }, 1500);
}

function stopRunPoll() {
  if (!pollTimer) return;
  clearInterval(pollTimer);
  pollTimer = null;
}

function watchIfRunning() {
  if (payload?.em_andamento) {
    setRunning(true);
    if (runOverlay.hidden) openRunOverlay();
    else paintRun();
    ensureRunPoll();
    return;
  }
  if (runLocal) {
    ensureRunPoll();
    return;
  }
  stopRunPoll();
  if (!runOverlay.hidden && runOverlay.dataset.state === 'running') {
    finishRun(true);
    setTimeout(closeRunOverlay, 1100);
  }
  if (runOverlay.dataset.state !== 'error') setRunning(false);
}

async function readJson(response) {
  const text = await response.text();
  try { return JSON.parse(text); } catch { return { mensagem: text || response.statusText }; }
}

async function load() {
  const response = await fetch('/api/dados');
  if (!response.ok) throw new Error('Não foi possível ler os dados guardados.');
  payload = await readJson(response);
  const key = `${payload.atualizado_em}|${payload.em_andamento}|${activeTab}`;
  if (key !== renderedKey) {
    renderedKey = key;
    render();
  }
  watchIfRunning();
}

function openModal(modal) {
  lastFocus = document.activeElement;
  modal.hidden = false;
  document.body.classList.add('modal-open');
}

function closeModal(modal) {
  modal.hidden = true;
  releaseScroll();
  if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
}

function openQuery(title, names) {
  document.getElementById('queryTitle').textContent = title;
  document.getElementById('queryBody').innerHTML = names.map((name) => {
    const sql = payload?.sql?.[name] || 'SQL indisponível.';
    return `<section class="query-block">
      <div class="query-head"><h4>${escapeHtml(name)}.sql</h4><button type="button" class="copy-query">Copiar query</button></div>
      <pre>${escapeHtml(sql)}</pre>
    </section>`;
  }).join('');
  openModal(queryModal);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  const copied = document.execCommand('copy');
  area.remove();
  if (!copied) throw new Error('Clipboard unavailable');
}

queryModal.addEventListener('click', async (event) => {
  const button = event.target.closest('.copy-query');
  if (!button) return;
  const sql = button.closest('.query-block').querySelector('pre').textContent;
  try {
    await copyText(sql);
    button.textContent = 'Copiada!';
    button.classList.add('is-done');
  } catch {
    button.textContent = 'Não foi possível copiar';
  }
  clearTimeout(button.resetTimer);
  button.resetTimer = setTimeout(() => {
    button.textContent = 'Copiar query';
    button.classList.remove('is-done');
  }, 1800);
});

function friendlyRunError(body) {
  const raw = String(body?.mensagem || '');
  const kept = 'Os números da tela continuam sendo os da última consulta que deu certo.';
  if (/quota|QueryUsagePerUserPerDay/i.test(raw)) {
    return `Não deu para atualizar: o limite diário de uso do BigQuery foi atingido. Tente de novo amanhã ou peça ao time de dados para aumentar a cota. ${kept}`;
  }
  if (/permission|access denied|403/i.test(raw)) {
    return `Não deu para atualizar: a conta de serviço não tem permissão para ler uma das tabelas${body?.consulta ? ` (consulta ${body.consulta})` : ''}. ${kept}`;
  }
  if (raw.includes('GOOGLE_SERVICE_ACCOUNT_JSON')) {
    return `Não deu para atualizar: ${raw} ${kept}`;
  }
  if (/credential|authenticat|401/i.test(raw)) {
    return `Não deu para atualizar: as credenciais do BigQuery não foram encontradas ou expiraram. ${kept}`;
  }
  const which = body?.consulta ? `A consulta ${body.consulta} falhou. ` : 'Falha ao rodar as consultas. ';
  return `${which}${kept}`;
}

async function runQueries() {
  closeModal(confirmModal);
  runLocal = true;
  setRunning(true);
  openRunOverlay();
  ensureRunPoll();
  try {
    const response = await fetch('/api/atualizar', { method: 'POST' });
    const body = await readJson(response);
    if (response.status === 409) {
      payload = { ...(payload || {}), em_andamento: true };
      runLocal = false;
      watchIfRunning();
      return;
    }
    if (!response.ok) {
      finishRun(false, body.consulta, friendlyRunError(body));
      setRunning(false);
      runLocal = false;
      return;
    }
    finishRun(true);
    renderedKey = '';
    await load();
    await new Promise((resolve) => setTimeout(resolve, 1100));
    closeRunOverlay();
    setRunning(false);
    runLocal = false;
    stopRunPoll();
  } catch (error) {
    finishRun(false, null, error.message);
    setRunning(false);
    runLocal = false;
  }
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.getElementById('themeLight').setAttribute('aria-pressed', theme === 'light' ? 'true' : 'false');
  document.getElementById('themeDark').setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
}

document.querySelector('.tabs').addEventListener('click', (event) => {
  const button = event.target.closest('[data-tab]');
  if (!button || button.dataset.tab === activeTab) return;
  activeTab = button.dataset.tab;
  renderedKey = '';
  render();
  renderedKey = `${payload?.atualizado_em}|${payload?.em_andamento}|${activeTab}`;
  window.scrollTo(0, 0);
});

panel.addEventListener('click', (event) => {
  const button = event.target.closest('.ver-query');
  if (!button) return;
  openQuery(button.dataset.title, button.dataset.queries.split(','));
});

document.body.addEventListener('click', (event) => {
  const closer = event.target.closest('[data-close]');
  if (closer) {
    if (closer.dataset.close === 'run') closeRunOverlay();
    else closeModal(closer.dataset.close === 'query' ? queryModal : confirmModal);
  }
  if (event.target === queryModal) closeModal(queryModal);
  if (event.target === confirmModal) closeModal(confirmModal);
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (!runOverlay.hidden && runOverlay.dataset.state === 'error') closeRunOverlay();
  else if (!queryModal.hidden) closeModal(queryModal);
  else if (!confirmModal.hidden) closeModal(confirmModal);
});

runButton.addEventListener('click', () => openModal(confirmModal));
document.getElementById('confirmRun').addEventListener('click', runQueries);
document.getElementById('themeLight').addEventListener('click', () => setTheme('light'));
document.getElementById('themeDark').addEventListener('click', () => setTheme('dark'));

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(paintCharts, 80);
});

const chartTip = document.createElement('div');
chartTip.className = 'chart-tip';
chartTip.setAttribute('role', 'tooltip');
document.body.appendChild(chartTip);
let tipSource = null;

function tipMarkup({ title, rows = [], note }) {
  const lines = rows.map((row) => `<div class="tip-row${row.strong ? ' is-total' : ''}">
    ${row.color ? `<i style="background:${escapeHtml(row.color)}"></i>` : '<i class="blank"></i>'}
    <span>${escapeHtml(row.name)}</span><b>${escapeHtml(row.value)}</b>
  </div>`).join('');
  return `<div class="tip-title">${escapeHtml(title)}</div>${lines}${note ? `<div class="tip-note">${escapeHtml(note)}</div>` : ''}`;
}

function hideTip() {
  tipSource?.classList.remove('is-hover');
  tipSource = null;
  chartTip.classList.remove('is-visible');
}

document.addEventListener('mousemove', (event) => {
  const source = event.target.closest?.('[data-tip]');
  if (!source) {
    if (tipSource) hideTip();
    return;
  }
  if (source !== tipSource) {
    tipSource?.classList.remove('is-hover');
    tipSource = source;
    source.classList.add('is-hover');
    try {
      chartTip.innerHTML = tipMarkup(JSON.parse(source.dataset.tip));
    } catch {
      hideTip();
      return;
    }
    chartTip.classList.add('is-visible');
  }
  const margin = 14;
  const { offsetWidth: w, offsetHeight: h } = chartTip;
  let left = event.clientX + margin;
  let top = event.clientY + margin;
  if (left + w > window.innerWidth - 8) left = event.clientX - w - margin;
  if (top + h > window.innerHeight - 8) top = event.clientY - h - margin;
  chartTip.style.transform = `translate(${Math.max(8, left)}px, ${Math.max(8, top)}px)`;
});

document.addEventListener('mouseleave', hideTip);
window.addEventListener('scroll', hideTip, { passive: true });

setTheme('light');
load().catch((error) => {
  generatedAt.textContent = 'Nenhuma consulta rodou ainda';
  setStatus(error.message, true);
});
