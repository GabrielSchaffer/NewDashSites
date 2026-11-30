import assert from 'node:assert/strict';
import test from 'node:test';
import {
  closedQuarters,
  contactClicks,
  csatBand,
  detailPerActiveSite,
  formatGeneratedLine,
  isAdvancedTemplate,
  leadsPerAgency,
  templateGroups,
  templateSplit,
} from '../public/metrics.js';

function month(mes, extra = {}) {
  return {
    mes,
    parcial: extra.parcial ?? 0,
    base_ativa: 1000,
    novas_imobiliarias: 10,
    leads_venda: 100,
    leads_aluguel: 40,
    leads_outros: 10,
    cliques_whatsapp: 200,
    cliques_form_imovel: 20,
    cliques_ligar: 10,
    cliques_agendar: 5,
    cliques_email: 5,
    cliques_form_contato: 10,
    views_imovel: 3000,
    dias: 30,
    sites_ativos_produto: 10,
    visitantes: 5000,
    ...extra,
  };
}

test('advanced templates include every name that does not start with Essencial', () => {
  assert.equal(isAdvancedTemplate('Desconhecido'), true);
  assert.equal(isAdvancedTemplate('Avançado 01'), true);
  assert.equal(isAdvancedTemplate('Essencial 02'), false);
  const split = templateSplit([
    { template: 'Essencial 01', sites: '800' },
    { template: 'Avançado 01', sites: 150 },
    { template: 'Desconhecido', sites: 50 },
  ]);
  assert.equal(split.advanced, 200);
  assert.equal(split.total, 1000);
  assert.equal(split.pct, 20);
  const groups = templateGroups([
    { template: 'Avançado 01', sites: 286 },
    { template: 'Avançado 02', sites: 111 },
    { template: 'Desconhecido', sites: 28 },
    { template: 'Essencial 02', sites: 1522 },
  ]);
  assert.equal(groups.buckets['Avançado 03'], 28);
  assert.equal(groups.advanced, 425);
  assert.equal(groups.essencial, 1522);
});

test('closed quarters ignore the open month and keep only full quarters', () => {
  const rows = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map((monthNumber, index) => (
    month(`2026-${monthNumber}`, { parcial: monthNumber === '11' ? 1 : 0, novas_imobiliarias: index + 1 })
  ));
  const quarters = closedQuarters(rows);
  assert.deepEqual(quarters.map((quarter) => quarter.key), ['2026-Q1', '2026-Q2', '2026-Q3']);
  assert.equal(quarters[0].leads, 450);
  assert.equal(quarters[0].clicks, 750);
  assert.equal(quarters[0].conversion, 5);
  assert.equal(quarters[0].leadsPerAgency, 0.15);
  assert.equal(quarters[0].novas, 6);
});

test('detail views per active site divide by days and by active sites', () => {
  assert.equal(detailPerActiveSite(month('2026-01')), 10);
  assert.equal(detailPerActiveSite(month('2026-01', { dias: 0 })), null);
  assert.equal(leadsPerAgency(month('2026-01')), 0.15);
  assert.equal(contactClicks(month('2026-01')), 250);
});

test('header stamp and csat bands', () => {
  assert.equal(
    formatGeneratedLine('2026-11-24 14:05', '2026-11-24'),
    'Consultas geradas em 24/11/2026 às 14:05 · dados até 24/11/2026',
  );
  assert.equal(formatGeneratedLine(null, null), 'Nenhuma consulta rodou ainda');
  assert.equal(csatBand(4.6), 'Excelente');
  assert.equal(csatBand(4.1), 'Bom');
  assert.equal(csatBand(3.2), 'Precisa melhorar');
  assert.equal(csatBand(2.4), 'Ruim');
  assert.equal(csatBand(1.2), 'Crítico');
});
