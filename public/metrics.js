const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function formatInt(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Math.round(Number(value)).toLocaleString('pt-BR');
}

export function formatCompact(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    return `${(n / 1_000_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  }
  if (abs >= 10_000) {
    return `${(n / 1_000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  }
  return formatInt(n);
}

export function formatDec(value, digits = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('pt-BR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPct(value, digits = 1) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return `${formatDec(value, digits)}%`;
}

export function monthLabel(mes) {
  const [year, month] = String(mes).split('-');
  const name = MONTHS[Number(month) - 1] || month;
  return `${name}/${String(year).slice(2)}`;
}

export function formatDay(iso) {
  const match = String(iso ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '—';
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatGeneratedLine(geradoEm, atualizadoAte) {
  const generated = String(geradoEm ?? '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  const until = String(atualizadoAte ?? '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!generated || !until) return 'Nenhuma consulta rodou ainda';
  return `Consultas geradas em ${generated[3]}/${generated[2]}/${generated[1]} às ${generated[4]}:${generated[5]} · dados até ${until[3]}/${until[2]}/${until[1]}`;
}

export function isPartial(row) {
  return Number(row?.parcial) === 1;
}

export function sortMonths(rows) {
  return [...(rows || [])]
    .filter((row) => row?.mes && row.mes !== 'Total')
    .sort((a, b) => String(a.mes).localeCompare(String(b.mes)));
}

export function latestMonth(rows) {
  const sorted = sortMonths(rows);
  return sorted.length ? sorted[sorted.length - 1] : null;
}

export function lastClosedMonth(rows) {
  const closed = sortMonths(rows).filter((row) => !isPartial(row));
  return closed.length ? closed[closed.length - 1] : null;
}

export function crmLeads(row) {
  return num(row?.leads_venda) + num(row?.leads_aluguel) + num(row?.leads_outros);
}

export function contactClicks(row) {
  return num(row?.cliques_whatsapp)
    + num(row?.cliques_form_imovel)
    + num(row?.cliques_ligar)
    + num(row?.cliques_agendar)
    + num(row?.cliques_email)
    + num(row?.cliques_form_contato);
}

export function otherClicks(row) {
  return contactClicks(row) - num(row?.cliques_whatsapp);
}

export function leadsPerAgency(row) {
  const base = num(row?.base_ativa);
  if (!base) return null;
  return crmLeads(row) / base;
}

export function detailPerActiveSite(row) {
  const days = num(row?.dias);
  const sites = num(row?.sites_ativos_produto);
  if (!days || !sites) return null;
  return num(row?.views_imovel) / days / sites;
}

export function isAdvancedTemplate(template) {
  return !String(template ?? '').startsWith('Essencial');
}

export function templateSplit(rows) {
  let advanced = 0;
  let essencial = 0;
  for (const row of rows || []) {
    const sites = num(row.sites);
    if (isAdvancedTemplate(row.template)) advanced += sites;
    else essencial += sites;
  }
  const total = advanced + essencial;
  return {
    advanced,
    essencial,
    total,
    pct: total ? (advanced / total) * 100 : null,
  };
}

export function novasDoMes(rows) {
  const current = sortMonths(rows).find((row) => isPartial(row)) || latestMonth(rows);
  if (!current) return null;
  return { row: current, value: num(current.novas_imobiliarias) };
}

export function stampFromMensal(rows) {
  const row = (rows || []).find((item) => item?.gerado_em && item?.atualizado_ate);
  if (!row) return null;
  return { geradoEm: row.gerado_em, atualizadoAte: row.atualizado_ate };
}

export function quarterKey(mes) {
  const [year, month] = String(mes).split('-').map(Number);
  return `${year}-Q${Math.ceil(month / 3)}`;
}

export function quarterLabel(key) {
  const [year, quarter] = String(key).split('-Q');
  return `${quarter}º trimestre ${year}`;
}

export function closedQuarters(rows, count = 3) {
  const groups = new Map();
  for (const row of sortMonths(rows)) {
    if (isPartial(row)) continue;
    const key = quarterKey(row.mes);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  return [...groups.entries()]
    .filter(([, months]) => months.length === 3)
    .slice(-count)
    .map(([key, months]) => {
      const leads = months.reduce((sum, row) => sum + crmLeads(row), 0);
      const clicks = months.reduce((sum, row) => sum + contactClicks(row), 0);
      const visitors = months.reduce((sum, row) => sum + num(row.visitantes), 0);
      const novas = months.reduce((sum, row) => sum + num(row.novas_imobiliarias), 0);
      const pageviews = months.reduce((sum, row) => sum + num(row.pageviews), 0);
      const rates = months.map((row) => leadsPerAgency(row)).filter((value) => value != null);
      return {
        key,
        label: quarterLabel(key),
        short: quarterShort(key),
        leads,
        leadsPerAgency: rates.length ? rates.reduce((sum, value) => sum + value, 0) / rates.length : null,
        clicks,
        visitors,
        conversion: visitors ? (clicks / visitors) * 100 : null,
        novas,
        pageviews,
      };
    });
}

export function upsellTotal(rows) {
  return (rows || []).find((row) => row.mes === 'Total') || null;
}

export function financialBreakdown(base) {
  if (!base) return null;
  const regular = num(base.regular);
  const inadimplente = num(base.inadimplente);
  const bloqueado = num(base.bloqueado);
  const ativas = num(base.imobiliarias_ativas);
  return {
    regular,
    inadimplente,
    bloqueado,
    semStatus: Math.max(ativas - regular - inadimplente - bloqueado, 0),
    ativas,
  };
}

export function csatBand(score) {
  if (score >= 4.5) return 'Excelente';
  if (score >= 4) return 'Bom';
  if (score >= 3) return 'Precisa melhorar';
  if (score >= 2) return 'Ruim';
  return 'Crítico';
}

export function share(part, total) {
  if (!total) return null;
  return (num(part) / num(total)) * 100;
}

export function quarterShort(key) {
  const [year, quarter] = String(key).split('-Q');
  return `Q${quarter}/${String(year).slice(2)}`;
}

export function previousMonth(rows, row) {
  const sorted = sortMonths(rows);
  const index = sorted.findIndex((item) => item.mes === row?.mes);
  return index > 0 ? sorted[index - 1] : null;
}

export function daysInMonth(mes) {
  const [year, month] = String(mes).split('-').map(Number);
  return new Date(year, month, 0).getDate();
}

export function templateGroups(rows) {
  const order = ['Avançado 01', 'Avançado 02', 'Avançado 03', 'Essencial 01', 'Essencial 02', 'Essencial 03'];
  const buckets = Object.fromEntries(order.map((label) => [label, 0]));
  for (const row of rows || []) {
    const name = String(row.template || '');
    const sites = num(row.sites);
    if (name.startsWith('Essencial 01')) buckets['Essencial 01'] += sites;
    else if (name.startsWith('Essencial 02')) buckets['Essencial 02'] += sites;
    else if (name.startsWith('Essencial')) buckets['Essencial 03'] += sites;
    else if (name.startsWith('Avançado 01')) buckets['Avançado 01'] += sites;
    else if (name.startsWith('Avançado 02')) buckets['Avançado 02'] += sites;
    else buckets['Avançado 03'] += sites;
  }
  const advanced = buckets['Avançado 01'] + buckets['Avançado 02'] + buckets['Avançado 03'];
  const essencial = buckets['Essencial 01'] + buckets['Essencial 02'] + buckets['Essencial 03'];
  const total = advanced + essencial;
  return {
    buckets,
    advanced,
    essencial,
    total,
    pct: total ? (advanced / total) * 100 : null,
  };
}

export function monthPoints(rows, valueOf) {
  return sortMonths(rows).map((row) => {
    const value = valueOf(row);
    return {
      label: monthLabel(row.mes),
      value: value == null || !Number.isFinite(Number(value)) ? null : Number(value),
      partial: isPartial(row),
    };
  });
}
