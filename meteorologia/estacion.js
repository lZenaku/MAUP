'use strict';

const skyUrl = 'https://api.open-meteo.com/v1/forecast?latitude=-16.409&longitude=-71.537&current=weather_code,cloud_cover,is_day&timezone=America%2FLima';
const refreshMs = 15 * 60 * 1000;

// Al conectar la estación, indicar la URL de un adaptador público de solo lectura.
// Debe devolver { readings: [{ timestamp, temperatureC, humidityPct, pressureHpa,
// windSpeedMs, windDirectionDeg, uvIndex }] } con hasta 30 días de mediciones.
// timestamp es ISO 8601 con zona horaria. Para lecturas ausentes, usar null.
// El adaptador puede leer de ThingSpeak o ThingsBoard sin exponer credenciales.
const stationUrl = '';

// Códigos de interpretación de Open-Meteo (WMO).
const weatherCodes = {
  0: ['Despejado', 'clear'], 1: ['Mayormente despejado', 'partly'], 2: ['Parcialmente nublado', 'partly'],
  3: ['Nublado', 'cloud'], 45: ['Niebla', 'fog'], 48: ['Niebla con escarcha', 'fog'],
  51: ['Llovizna ligera', 'rain'], 53: ['Llovizna moderada', 'rain'], 55: ['Llovizna intensa', 'rain'],
  56: ['Llovizna helada ligera', 'rain'], 57: ['Llovizna helada intensa', 'rain'],
  61: ['Lluvia ligera', 'rain'], 63: ['Lluvia moderada', 'rain'], 65: ['Lluvia intensa', 'rain'],
  66: ['Lluvia helada ligera', 'rain'], 67: ['Lluvia helada intensa', 'rain'],
  71: ['Nevada ligera', 'snow'], 73: ['Nevada moderada', 'snow'], 75: ['Nevada intensa', 'snow'],
  77: ['Nieve granulada', 'snow'], 80: ['Chubascos ligeros', 'rain'], 81: ['Chubascos moderados', 'rain'],
  82: ['Chubascos intensos', 'rain'], 85: ['Chubascos de nieve ligeros', 'snow'],
  86: ['Chubascos de nieve fuertes', 'snow'], 95: ['Tormenta eléctrica', 'storm'],
  96: ['Tormenta con granizo ligero', 'storm'], 97: ['Tormenta fuerte', 'storm'],
  99: ['Tormenta con granizo intenso', 'storm']
};

const metrics = {
  temperatureC: {label: 'Temperatura', unit: '°C', icon: 'thermo'},
  humidityPct: {label: 'Humedad relativa', unit: '%', icon: 'drop'},
  pressureHpa: {label: 'Presión atmosférica', unit: 'hPa', icon: 'pressure'},
  windSpeedMs: {label: 'Velocidad del viento', unit: 'km/h', icon: 'wind'},
  windDirectionDeg: {label: 'Dirección del viento', unit: '°', icon: 'compass'},
  uvIndex: {label: 'Índice UV', unit: '', icon: 'sun'}
};
const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const number = new Intl.NumberFormat('es-PE', {maximumFractionDigits: 1});
const limaDate = new Intl.DateTimeFormat('es-PE', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima'});
const axisHours = new Intl.DateTimeFormat('es-PE', {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Lima'});
const axisDays = new Intl.DateTimeFormat('es-PE', {day: 'numeric', month: 'short', timeZone: 'America/Lima'});
const byId = id => document.getElementById(id);
const sky = byId('sky');
const skyStatus = byId('sky-status');
const stationStatus = byId('station-status');
const metricSelect = byId('metric');
const rangeButtons = [...document.querySelectorAll('.ranges button')];
const canvas = byId('plot');
const scrubber = byId('plot-scrubber');
const metricCards = new Map();
const dayMs = 24 * 60 * 60 * 1000;
let days = 1;
let readings = [];
let series = [];
let plotEnd = Date.now();
let refreshInProgress = false;
let lastRefresh = 0;
let hasSkyReading = false;

async function fetchJson(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {signal: controller.signal, cache: 'no-cache'});
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
  }
}

async function refreshSky() {
  try {
    const {current} = await fetchJson(skyUrl);
    const {weather_code, is_day, cloud_cover} = current ?? {};
    const light = is_day === 1 ? 'day' : is_day === 0 ? 'night' : '';
    const validCover = Number.isFinite(cloud_cover) && cloud_cover >= 0 && cloud_cover <= 100;
    if (!Number.isInteger(weather_code) && !light && !validCover) throw new Error('Lectura del cielo vacía');

    const [condition, icon] = weatherCodes[weather_code] ?? ['Estado no disponible', 'cloud'];
    const orb = light === 'night' ? 'moon' : 'sun';
    const partlyCloudy = icon === 'partly' && Boolean(light);
    let primaryIcon = icon;
    if (icon === 'clear' || icon === 'partly') primaryIcon = light ? orb : 'cloud';
    sky.dataset.light = light;
    byId('sky-condition').textContent = condition;
    byId('sky-moment').textContent = light === 'day' ? 'Día' : light === 'night' ? 'Noche' : '—';
    byId('sky-clouds').textContent = validCover ? number.format(cloud_cover) + ' %' : '—';
    byId('sky-orb').querySelector('use').setAttribute('href', '#i-' + primaryIcon);
    byId('sky-overlay').hidden = !partlyCloudy;
    sky.querySelector('.sky-art').classList.toggle('has-cloud', partlyCloudy);
    skyStatus.textContent = 'Actualización cada 15 min';
    hasSkyReading = true;
  } catch {
    if (!hasSkyReading) byId('sky-condition').textContent = 'Cielo no disponible';
    skyStatus.textContent = hasSkyReading ? 'Última consulta disponible' : 'La consulta se reintentará automáticamente';
  }
}

function buildMetricCards() {
  const container = byId('measurements');
  const template = byId('measurement-template');
  for (const [key, metric] of Object.entries(metrics)) {
    const card = template.content.firstElementChild.cloneNode(true);
    card.dataset.metric = key;
    card.querySelector('dt span').textContent = metric.label;
    card.querySelector('use').setAttribute('href', '#i-' + metric.icon);
    card.querySelector('.reading-unit').textContent = metric.unit;
    const entry = {value: card.querySelector('.reading-value')};
    if (key === 'uvIndex') {
      const scale = document.createElement('div');
      scale.className = 'uv-scale';
      scale.setAttribute('aria-hidden', 'true');
      entry.marker = document.createElement('span');
      entry.marker.hidden = true;
      scale.append(entry.marker);
      entry.level = document.createElement('p');
      entry.level.className = 'uv-level';
      entry.level.hidden = true;
      card.querySelector('dd').append(scale, entry.level);
    }
    container.append(card);
    metricCards.set(key, entry);
    metricSelect.add(new Option(metric.label, key));
  }
}

function measurementValue(sample, key) {
  const value = sample?.[key];
  if (!Number.isFinite(value)) return null;
  switch (key) {
    case 'humidityPct': return value >= 0 && value <= 100 ? value : null;
    case 'pressureHpa': return value > 0 ? value : null;
    case 'windSpeedMs': return value >= 0 ? value * 3.6 : null;
    case 'windDirectionDeg': return value >= 0 && value <= 360 ? value % 360 : null;
    case 'uvIndex': return value >= 0 ? value : null;
    default: return value;
  }
}

function uvLevel(value) {
  if (value < 3) return 'Bajo';
  if (value < 6) return 'Moderado';
  if (value < 8) return 'Alto';
  if (value < 11) return 'Muy alto';
  return 'Extremo';
}

function showMeasurements(sample) {
  for (const [key, card] of metricCards) {
    const value = measurementValue(sample, key);
    card.value.textContent = value === null ? '—' : number.format(value);
    if (key === 'windDirectionDeg' && value !== null) {
      card.value.textContent = directions[Math.round(value / 22.5) % directions.length] + ' ' + number.format(value);
    }
    if (key === 'uvIndex') {
      card.marker.hidden = card.level.hidden = value === null;
      if (value !== null) {
        card.marker.style.left = Math.min(100, value / 13 * 100) + '%';
        card.level.textContent = uvLevel(value);
      }
    }
  }
}

async function refreshStation() {
  if (!stationUrl) return;
  try {
    const payload = await fetchJson(stationUrl);
    if (!Array.isArray(payload.readings)) throw new Error('Formato de lecturas inválido');
    const byTime = new Map();
    for (const sample of payload.readings) {
      if (!sample || typeof sample.timestamp !== 'string' || !/(Z|[+-]\d{2}:\d{2})$/i.test(sample.timestamp)) continue;
      const time = Date.parse(sample.timestamp);
      if (Number.isFinite(time) && Object.keys(metrics).some(key => measurementValue(sample, key) !== null)) {
        byTime.set(time, {sample, time});
      }
    }
    readings = [...byTime.values()].sort((a, b) => a.time - b.time);
    const last = readings.at(-1);
    showMeasurements(last?.sample);
    stationStatus.dataset.state = last ? 'online' : '';
    stationStatus.textContent = last ? 'Datos disponibles' : 'En espera de lecturas';
    byId('station-message').textContent = last
      ? 'Última lectura · ' + limaDate.format(last.time) + ' (hora de Perú)'
      : 'La estación aún no ha enviado mediciones.';
  } catch {
    stationStatus.dataset.state = '';
    stationStatus.textContent = readings.length ? 'Últimas lecturas disponibles' : 'Estación no disponible';
    byId('station-message').textContent = readings.length
      ? 'No se pudieron actualizar las lecturas. Último registro · ' + limaDate.format(readings.at(-1).time)
      : 'No se pudo consultar la estación. Volveremos a intentar automáticamente.';
  } finally {
    updateHistory();
  }
}

function updateHistory() {
  const key = metricSelect.value;
  const metric = metrics[key];
  plotEnd = Date.now();
  const start = plotEnd - days * dayMs;
  series = readings.filter(row => row.time >= start && row.time <= plotEnd)
    .map(row => ({time: row.time, value: measurementValue(row.sample, key)}));
  const count = series.filter(point => point.value !== null).length;
  byId('plot-empty').hidden = count > 0;
  canvas.hidden = byId('plot-summary').hidden = byId('plot-inspect').hidden = count === 0;
  if (count === 0) {
    byId('empty-title').textContent = readings.length ? 'Sin lecturas para este período' : 'Aún no hay mediciones';
    byId('empty-message').textContent = readings.length ? 'Prueba con otra variable o período.' : 'El historial se mostrará aquí cuando lleguen las primeras lecturas.';
    return;
  }

  scrubber.max = String(count - 1);
  scrubber.value = scrubber.max;
  scrubber.disabled = count === 1;
  canvas.setAttribute('aria-label', 'Historial de ' + metric.label.toLowerCase() + ' (' + count + ' mediciones)');
  byId('plot-summary').textContent = number.format(count) + (count === 1 ? ' lectura' : ' lecturas') + ' · hora de Perú';
  drawHistory();
}

function showSelectedReading(point, key) {
  const {unit} = metrics[key];
  const suffix = unit ? ' ' + unit : '';
  byId('plot-reading').textContent = limaDate.format(point.time) + ' · ' + number.format(point.value) + suffix;
}

function drawHistory() {
  if (canvas.hidden) return;
  const key = metricSelect.value;
  const points = series.filter(point => point.value !== null);
  const selected = points[Number(scrubber.value)];
  showSelectedReading(selected, key);

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  let min = points[0].value;
  let max = min;
  for (const {value} of points) {
    min = Math.min(value, min);
    max = Math.max(value, max);
  }
  const padding = Math.max((max - min) * .12, .2);
  const isDirection = key === 'windDirectionDeg';
  min = isDirection ? 0 : min - padding;
  max = isDirection ? 360 : max + padding;

  const left = 49;
  const right = width - 16;
  const top = 15;
  const bottom = height - 29;
  const span = days * dayMs;
  const start = plotEnd - span;
  const x = time => left + (right - left) * (time - start) / span;
  const y = value => top + (bottom - top) * (max - value) / (max - min);
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = '#51685e';
  ctx.strokeStyle = '#dce6df';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  for (let tick = 0; tick <= 4; tick++) {
    const value = min + (max - min) * tick / 4;
    ctx.fillText(number.format(value), left - 7, y(value));
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
  }
  const timeAxis = days === 1 ? axisHours : axisDays;
  const timeTicks = width < 480 ? 2 : 4;
  for (let tick = 0; tick <= timeTicks; tick++) {
    const time = start + span * tick / timeTicks;
    ctx.textAlign = tick === 0 ? 'left' : tick === timeTicks ? 'right' : 'center';
    ctx.fillText(timeAxis.format(time), x(time), bottom + 15);
  }
  ctx.strokeStyle = '#1e694e';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let previous = null;
  for (const point of series) {
    if (point.value === null) {
      previous = null;
      continue;
    }
    const crossesNorth = isDirection && previous && Math.abs(point.value - previous.value) > 180;
    if (!previous || crossesNorth) ctx.moveTo(x(point.time), y(point.value));
    else ctx.lineTo(x(point.time), y(point.value));
    previous = point;
  }
  ctx.stroke();

  if (points.length <= 48) {
    ctx.fillStyle = '#1e694e';
    for (const point of points) {
      ctx.beginPath();
      ctx.arc(x(point.time), y(point.value), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.beginPath();
  ctx.strokeStyle = '#81aa97';
  ctx.lineWidth = 1;
  ctx.moveTo(x(selected.time), top);
  ctx.lineTo(x(selected.time), bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.fillStyle = '#1e694e';
  ctx.arc(x(selected.time), y(selected.value), 4, 0, Math.PI * 2);
  ctx.fill();
}

async function refresh() {
  if (refreshInProgress) return;
  refreshInProgress = true;
  lastRefresh = Date.now();
  try {
    await Promise.all([refreshSky(), refreshStation()]);
  } finally {
    refreshInProgress = false;
  }
}

buildMetricCards();
metricSelect.addEventListener('change', updateHistory);
for (const button of rangeButtons) {
  button.addEventListener('click', () => {
    days = Number(button.dataset.days);
    for (const option of rangeButtons) option.setAttribute('aria-pressed', String(option === button));
    updateHistory();
  });
}
scrubber.addEventListener('input', drawHistory);
new ResizeObserver(drawHistory).observe(canvas.parentElement);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - lastRefresh >= refreshMs) refresh();
});
refresh();
setInterval(refresh, refreshMs);
