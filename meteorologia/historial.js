import {dayMs, dayRange, fetchStation, limaDate, limaDay, makeCsv, measurementValue, metrics, number, readNumber, station} from './datos-estacion.js';

const byId = id => document.getElementById(id);
const axisHours = new Intl.DateTimeFormat('es-PE', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima'});
const axisDays = new Intl.DateTimeFormat('es-PE', {day: 'numeric', month: 'short', timeZone: 'America/Lima'});
const axisDayHours = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima'
});

export function initHistory() {
  const form = byId('history-form');
  const from = byId('history-from');
  const to = byId('history-to');
  const status = byId('history-status');
  const reload = byId('history-reload');
  const download = byId('history-download');
  const buttons = [...form.querySelectorAll('[data-days]')];
  const grid = byId('history-grid');
  const template = byId('history-template');
  const plots = new Map();
  const resizeObserver = new ResizeObserver(entries => {
    for (const {target} of entries) plots.get(target)?.();
  });
  let preset = 1;
  let pending;

  function renderHistory(data, bounds) {
    resizeObserver.disconnect();
    plots.clear();
    const cards = Object.entries(metrics).map(([key, metric]) => ({
      ...metric, direction: key === 'windDirectionDeg', value: values => measurementValue(values, key)
    }));
    const known = new Set(Object.values(station.keys));
    for (const key of data.keys) {
      if (!known.has(key) && data.rows.some(({values}) => numericField(values, key) !== null)) {
        cards.push({label: key, unit: '', value: values => numericField(values, key)});
      }
    }

    const content = document.createDocumentFragment();
    for (const [index, card] of cards.entries()) {
      const article = template.content.firstElementChild.cloneNode(true);
      const unit = card.unit ? ' (' + card.unit + ')' : '';
      article.querySelector('h3').textContent = card.label + unit;
      content.appendChild(article);
      const points = [];
      for (const {timestamp, values} of data.rows) {
        const value = card.value(values);
        if (value !== null) points.push({timestamp, value});
      }
      if (!points.length) {
        if (bounds) article.querySelector('.plot-empty span').textContent = 'Sin lecturas en este período';
        continue;
      }

      const canvas = article.querySelector('canvas');
      const summary = article.querySelector('.plot-summary');
      const inspect = article.querySelector('.plot-inspect');
      const scrubber = inspect.querySelector('input');
      const reading = inspect.querySelector('output');
      article.querySelector('.plot-empty').hidden = true;
      canvas.hidden = summary.hidden = inspect.hidden = false;
      canvas.setAttribute('aria-label', 'Historial de ' + card.label + unit);
      scrubber.id = 'history-point-' + index;
      scrubber.max = String(points.length - 1);
      scrubber.value = scrubber.max;
      scrubber.disabled = points.length === 1;
      reading.setAttribute('for', scrubber.id);
      let min = points[0].value;
      let max = min;
      for (const {value} of points) {
        min = Math.min(value, min);
        max = Math.max(value, max);
      }
      summary.textContent = number.format(points.length) + (points.length === 1 ? ' lectura' : ' lecturas');
      const plot = () => {
        const selected = points[Number(scrubber.value)];
        const suffix = card.unit ? ' ' + card.unit : '';
        reading.textContent = limaDate.format(selected.timestamp) + ' · ' + number.format(selected.value) + suffix;
        drawPlot(canvas, bounds, points, selected, min, max, card.direction);
      };
      scrubber.addEventListener('input', plot);
      plots.set(canvas.parentElement, plot);
    }
    grid.replaceChildren(content);
    for (const target of plots.keys()) resizeObserver.observe(target);
  }

  function setPreset(days, now = Date.now()) {
    preset = days;
    for (const button of buttons) button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
    if (!days) return;
    from.value = limaDay(now - days * dayMs);
    to.value = limaDay(now);
  }

  function stopQuery() {
    pending?.abort();
    pending = null;
    reload.disabled = download.disabled = !station.endpoint;
    grid.removeAttribute('aria-busy');
  }

  function currentRange(endTs) {
    if (!preset) return dayRange(from.value, to.value);
    return {startTs: endTs - preset * dayMs, endTs};
  }

  async function queryHistory(saveCsv = false) {
    stopQuery();
    const now = Date.now();
    if (preset) setPreset(preset, now);
    const bounds = currentRange(now);
    to.setCustomValidity(bounds ? '' : 'La fecha Hasta debe ser igual o posterior a Desde.');
    if (!form.reportValidity() || !bounds) return;
    if (!station.endpoint) {
      status.textContent = 'Conexión con ThingsBoard pendiente.';
      return;
    }

    const request = new AbortController();
    pending = request;
    reload.disabled = download.disabled = true;
    grid.setAttribute('aria-busy', 'true');
    status.textContent = saveCsv ? 'Preparando el CSV…' : 'Consultando el historial…';
    try {
      const data = await fetchStation(bounds, request.signal);
      if (pending !== request) return;
      renderHistory(data, bounds);
      const count = data.rows.length;
      if (count === 0) {
        status.textContent = 'No hay registros en el período seleccionado.';
        return;
      }
      status.textContent = number.format(count) + (count === 1 ? ' registro' : ' registros') + ' · hora de Perú';
      if (saveCsv) downloadCsv(data, bounds);
    } catch {
      if (pending === request) status.textContent = 'No se pudo completar la consulta. Vuelve a intentar.';
    } finally {
      if (pending === request) stopQuery();
    }
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      setPreset(Number(button.dataset.days));
      queryHistory();
    });
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    queryHistory();
  });
  download.addEventListener('click', () => queryHistory(true));
  for (const input of [from, to]) {
    input.addEventListener('input', () => {
      stopQuery();
      setPreset(null);
      to.setCustomValidity('');
      if (station.endpoint) status.textContent = 'Fechas modificadas. Pulsa Recargar o Descargar CSV.';
    });
  }
  setPreset(1);
  renderHistory({keys: [], rows: []}, null);
  if (station.endpoint) queryHistory();
  else stopQuery();
}

function numericField(values, key) {
  return Object.hasOwn(values, key) ? readNumber(values[key]) : null;
}

function downloadCsv(data, bounds) {
  const blob = new Blob([makeCsv(data)], {type: 'text/csv;charset=utf-8'});
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = 'EBIU_' + limaDay(bounds.startTs) + '_a_' + limaDay(bounds.endTs) + '.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

function drawPlot(canvas, {startTs, endTs}, points, selected, min, max, direction) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const padding = Math.max((max - min) * .12, .2);
  min = direction ? 0 : min - padding;
  max = direction ? 360 : max + padding;
  const left = 48;
  const right = width - 14;
  const top = 14;
  const bottom = height - 25;
  const span = Math.max(endTs - startTs, 1);
  const x = timestamp => left + (right - left) * (timestamp - startTs) / span;
  const y = value => top + (bottom - top) * (max - value) / (max - min);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#51685e';
  ctx.strokeStyle = '#dce6df';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (let tick = 0; tick <= 4; tick++) {
    const value = min + (max - min) * tick / 4;
    ctx.fillText(number.format(value), left - 6, y(value));
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
  }
  let timeAxis = axisDays;
  if (span <= dayMs) timeAxis = axisHours;
  else if (span <= 3 * dayMs) timeAxis = axisDayHours;
  const timeTicks = width < 350 && timeAxis === axisDayHours ? 1 : width < 480 ? 2 : 4;
  for (let tick = 0; tick <= timeTicks; tick++) {
    const time = startTs + span * tick / timeTicks;
    ctx.textAlign = tick === 0 ? 'left' : tick === timeTicks ? 'right' : 'center';
    ctx.fillText(timeAxis.format(time), x(time), bottom + 13);
  }

  ctx.strokeStyle = ctx.fillStyle = '#1e694e';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let previous;
  for (const point of points) {
    const crossesNorth = direction && previous && Math.abs(point.value - previous.value) > 180;
    if (!previous || crossesNorth) ctx.moveTo(x(point.timestamp), y(point.value));
    else ctx.lineTo(x(point.timestamp), y(point.value));
    previous = point;
  }
  ctx.stroke();
  if (points.length <= 48) {
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(x(point.timestamp), y(point.value), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.beginPath();
  ctx.strokeStyle = '#81aa97';
  ctx.lineWidth = 1;
  ctx.moveTo(x(selected.timestamp), top);
  ctx.lineTo(x(selected.timestamp), bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x(selected.timestamp), y(selected.value), 4, 0, Math.PI * 2);
  ctx.fill();
}
