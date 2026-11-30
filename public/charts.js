import { escapeHtml } from './metrics.js';

const FONT = 'Inter, "Segoe UI", sans-serif';
const INK = 'var(--ink)';
const AXIS = 'var(--muted)';
const FADED = 'var(--faint)';
const GRID = 'var(--line)';

function finite(points) {
  return points.map((point) => point.value).filter((value) => value != null && Number.isFinite(value));
}

function fittedScale(values) {
  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const pad = (maxValue - minValue) * 0.34 || Math.abs(maxValue) * 0.18 || 1;
  return {
    min: minValue >= 0 ? Math.max(0, minValue - pad) : minValue - pad,
    max: maxValue + pad * 0.55,
  };
}

function textNode(x, y, value, { fill, size = 12, weight = 600, anchor = 'middle' } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" fill="${fill}" font-family="${FONT}" font-size="${size}" font-weight="${weight}">${escapeHtml(value)}</text>`;
}

function gridLines(x1, x2, top, bottom, rows) {
  const lines = [];
  for (let index = 0; index < rows; index += 1) {
    const y = top + ((bottom - top) * index) / (rows - 1);
    lines.push(`<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${GRID}" stroke-width="1"></line>`);
  }
  return lines.join('');
}

function tipValue(value, format) {
  if (Number.isInteger(value) && Math.abs(value) >= 1000) return value.toLocaleString('pt-BR');
  return format(value);
}

export function tipAttr(title, rows, note) {
  return ` data-tip="${escapeHtml(JSON.stringify({ title, rows, note }))}"`;
}

function hoverZone(x, y, w, h, tip) {
  return `<rect class="hover-zone" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(w, 1).toFixed(1)}" height="${Math.max(h, 1).toFixed(1)}"${tip}></rect>`;
}

function shouldShowLabel(index, count, slot) {
  if (slot >= 40 || index === count - 1) return true;
  return index % 2 === 0;
}

export function legend(items) {
  return `<div class="legend">${items.map((item) => `<span><i style="background:${item.color}"></i>${escapeHtml(item.name)}</span>`).join('')}</div>`;
}

export function lineChart(series, options = {}) {
  const format = options.format || String;
  const count = series[0]?.points.length || 0;
  if (!count) return '<p class="empty">Sem pontos para o gráfico.</p>';
  const values = series.flatMap((item) => finite(item.points));
  if (!values.length) return '<p class="empty">Sem pontos para o gráfico.</p>';

  const width = Math.max(260, Math.round(options.width || 720));
  const height = options.height || (series.length > 1 ? 248 : 214);
  const size = width < 520 ? 11 : 12;
  const single = series.length === 1;
  const { min, max } = fittedScale(values);
  const span = max - min || 1;
  const pad = { top: series.length > 1 ? 46 : 30, right: 28, bottom: 30, left: 22 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const xAt = (index) => (count === 1 ? width / 2 : pad.left + (plotW * index) / (count - 1));
  const yAt = (value) => pad.top + plotH - ((value - min) / span) * plotH;
  const grid = gridLines(pad.left - 10, width - pad.right + 10, pad.top + plotH * 0.18, pad.top + plotH + 6, 4);

  const drawn = series.map((item, seriesIndex) => {
    const solid = [];
    const dashed = [];
    item.points.forEach((point, index) => {
      if (index === 0 || point.value == null || item.points[index - 1].value == null) return;
      const from = item.points[index - 1];
      const segment = `M ${xAt(index - 1).toFixed(1)} ${yAt(from.value).toFixed(1)} L ${xAt(index).toFixed(1)} ${yAt(point.value).toFixed(1)}`;
      if (point.partial) dashed.push(segment);
      else solid.push(segment);
    });
    const dots = item.points.map((point, index) => {
      if (point.value == null) return '';
      const x = xAt(index);
      const y = yAt(point.value);
      const radius = width < 480 ? 3.4 : 4;
      let labelY = y - 9 - seriesIndex * (size + 2);
      if (labelY < size) labelY = y + size + 6;
      const fill = point.partial ? '#FFFFFF' : item.color;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${radius}" fill="${fill}" stroke="${item.color}" stroke-width="${point.partial ? 2 : 0}"></circle>
        ${textNode(x, labelY, format(point.value), { fill: single ? INK : item.color, size, weight: 600 })}`;
    }).join('');
    return `<path d="${solid.join(' ')}" fill="none" stroke="${item.color}" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round"></path>
      <path d="${dashed.join(' ')}" fill="none" stroke="${item.color}" stroke-width="2.25" stroke-dasharray="4.5 4" stroke-linejoin="round" stroke-linecap="round"></path>
      ${dots}`;
  }).join('');

  const slot = count > 1 ? plotW / (count - 1) : plotW;
  const labels = series[0].points.map((point, index) => (shouldShowLabel(index, count, slot)
    ? textNode(xAt(index), height - 6, point.label, { fill: AXIS, size: 11, weight: 600 })
    : '')).join('');

  const zones = series[0].points.map((point, index) => {
    const rows = series
      .filter((item) => item.points[index]?.value != null)
      .map((item) => ({ name: item.name, color: item.color, value: tipValue(item.points[index].value, format) }));
    if (!rows.length) return '';
    const half = count > 1 ? slot / 2 : plotW / 2;
    return hoverZone(xAt(index) - half, 0, half * 2, height, tipAttr(point.label, rows, point.partial ? 'Mês em andamento' : ''));
  }).join('');

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img">${grid}${drawn}${labels}${zones}</svg>`;
}

export function groupedColumns(categories, series, options = {}) {
  const format = options.format || String;
  if (!categories.length) return '<p class="empty">Sem pontos para o gráfico.</p>';
  const values = series.flatMap((item) => item.values).filter((value) => Number.isFinite(value));
  const max = Math.max(...values, 1) * 1.16;
  const width = Math.max(320, Math.round(options.width || 760));
  const height = options.height || 248;
  const size = width < 640 ? 10 : 12;
  const pad = { top: 22, right: 6, bottom: 26, left: 6 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const groupW = plotW / categories.length;
  const gap = 4;
  const barW = Math.min(56, Math.max(10, (groupW * 0.8 - gap * (series.length - 1)) / series.length));
  const grid = gridLines(pad.left, width - pad.right, pad.top, pad.top + plotH, 4);

  const bars = categories.map((category, index) => {
    const origin = pad.left + groupW * index + groupW / 2;
    const offset = ((series.length - 1) * (barW + gap)) / 2;
    const columns = series.map((item, seriesIndex) => {
      const value = item.values[index] || 0;
      const h = (value / max) * plotH;
      const x = origin - offset + seriesIndex * (barW + gap) - barW / 2;
      const y = pad.top + plotH - h;
      const fade = category.partial ? 0.42 : 1;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 0).toFixed(1)}" rx="4" fill="${item.color}" fill-opacity="${fade}"></rect>
        ${textNode(x + barW / 2, y - 6, format(value), { fill: category.partial ? FADED : INK, size, weight: 600 })}`;
    }).join('');
    const rows = series.map((item) => ({ name: item.name, color: item.color, value: tipValue(item.values[index] || 0, format) }));
    const zone = hoverZone(pad.left + groupW * index, 0, groupW, height, tipAttr(category.label, rows, category.partial ? 'Mês em andamento' : ''));
    return `${columns}${textNode(origin, height - 6, category.label, { fill: category.partial ? FADED : AXIS, size: 11, weight: 500 })}${zone}`;
  }).join('');

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img">${grid}${bars}</svg>`;
}

export function stackedColumns(categories, series, options = {}) {
  const format = options.format || String;
  if (!categories.length) return '<p class="empty">Sem pontos para o gráfico.</p>';
  const totals = categories.map((_, index) => series.reduce((sum, item) => sum + (item.values[index] || 0), 0));
  const max = Math.max(...totals, 1) * 1.14;
  const width = Math.max(320, Math.round(options.width || 760));
  const height = options.height || 268;
  const pad = { top: 24, right: 8, bottom: 26, left: 8 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const slot = plotW / categories.length;
  const barW = Math.min(64, Math.max(16, slot * 0.72));
  const grid = gridLines(pad.left, width - pad.right, pad.top + plotH * 0.12, pad.top + plotH, 5);

  const bars = categories.map((category, index) => {
    const x = pad.left + slot * index + (slot - barW) / 2;
    let y = pad.top + plotH;
    const parts = series.map((item) => {
      const value = item.values[index] || 0;
      const h = (value / max) * plotH;
      y -= h;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(h, 0.4).toFixed(1)}" fill="${item.color}" fill-opacity="${category.partial ? 0.45 : 1}"></rect>`;
    }).join('');
    const top = pad.top + plotH - (totals[index] / max) * plotH;
    const rows = [...series].reverse().map((item) => ({ name: item.name, color: item.color, value: tipValue(item.values[index] || 0, format) }));
    rows.push({ name: 'Total', value: tipValue(totals[index], format), strong: true });
    const zone = hoverZone(pad.left + slot * index, 0, slot, height, tipAttr(category.label, rows, category.partial ? 'Mês em andamento' : ''));
    return `${parts}${zone}
      ${textNode(x + barW / 2, top - 7, format(totals[index]), { fill: category.partial ? FADED : INK, size: 11, weight: 600 })}
      ${textNode(x + barW / 2, height - 6, category.label, { fill: category.partial ? FADED : AXIS, size: 11, weight: 500 })}`;
  }).join('');

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img">${grid}${bars}</svg>`;
}

export function quarterColumns(quarters, valueOf, format) {
  const values = quarters.map((quarter) => valueOf(quarter) || 0);
  const max = Math.max(...values, 1);
  return `<div class="q-bars">${quarters.map((quarter, index) => {
    const value = values[index];
    const height = Math.max(10, (value / max) * 88);
    const hot = index === quarters.length - 1;
    const name = String(quarter.short || '').split('/')[0];
    const tip = tipAttr(quarter.label || quarter.short || name, [{ name: 'Resultado', value: tipValue(value, format) }]);
    return `<div class="q-col${hot ? ' is-hot' : ''}"${tip}>
      <span class="q-val">${escapeHtml(format(value))}</span>
      <span class="q-bar" style="height:${height.toFixed(0)}px"></span>
      <span class="q-name">${escapeHtml(name)}</span>
    </div>`;
  }).join('')}</div>`;
}

export function horizontalBars(items, options = {}) {
  if (!items.length) return '<p class="empty">Sem linhas para este recorte.</p>';
  const max = options.max || Math.max(...items.map((item) => item.value), 1);
  const variant = options.thick ? ' thick' : options.wide ? ' channel' : options.slim ? ' slim' : '';
  const container = options.slim ? ' is-slim' : options.thick ? ' is-thick' : '';
  return `<div class="hbars${container}">${items.map((item) => {
    const width = Math.max((item.value / max) * 100, item.value > 0 ? 0.8 : 0);
    const value = item.valueHtml != null ? item.valueHtml : escapeHtml(item.valueText || '');
    const tipText = item.valueHtml != null
      ? item.valueHtml.replace(/<\/b>/g, ' · ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&')
      : (item.valueText || tipValue(item.value, String));
    const tip = tipAttr(item.label, [{ name: options.tipName || 'Valor', color: item.color, value: tipText }]);
    return `<div class="hbar${variant}"${tip}>
      <span class="hbar-name">${escapeHtml(item.label)}</span>
      <span class="hbar-track"><span class="hbar-fill" style="width:${width.toFixed(1)}%;background:${item.color}"></span></span>
      <span class="hbar-value">${value}</span>
    </div>`;
  }).join('')}</div>`;
}

function arcPoint(cx, cy, radius, degFromLeft) {
  const rad = Math.PI * (1 - degFromLeft / 180);
  return { x: cx + radius * Math.cos(rad), y: cy - radius * Math.sin(rad) };
}

function arcPath(cx, cy, radius, degrees) {
  const span = Math.max(0, Math.min(180, degrees));
  if (span <= 0) return '';
  const start = arcPoint(cx, cy, radius, 0);
  const end = arcPoint(cx, cy, radius, span);
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export function scoreGauge(score, scoreText) {
  const safe = Math.max(0, Math.min(5, Number(score) || 0));
  return `<div class="gauge"${tipAttr('Nota média', [{ name: 'Escala de 1 a 5', color: '#F5B400', value: scoreText }])}>
    <svg viewBox="0 0 240 142" aria-hidden="true">
      <path d="${arcPath(120, 126, 92, 180)}" fill="none" stroke="var(--track)" stroke-width="18" stroke-linecap="round"></path>
      <path d="${arcPath(120, 126, 92, (safe / 5) * 180)}" fill="none" stroke="#F5B400" stroke-width="18" stroke-linecap="round"></path>
    </svg>
    <strong>${escapeHtml(scoreText)}</strong>
  </div>`;
}
