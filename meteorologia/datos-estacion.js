// URL pública del adaptador ThingsBoard y nombres exactos de la telemetría del ESP8266.
// Configurar solo la URL y los nombres aquí. La credencial REST vive en el servidor.
export const station = {
  endpoint: '',
  keys: {
    temperatureC: 'temperatureC',
    humidityPct: 'humidityPct',
    pressureHpa: 'pressureHpa',
    windSpeedMs: 'windSpeedMs',
    windDirectionDeg: 'windDirectionDeg',
    uvIndex: 'uvIndex'
  }
};

export const metrics = {
  temperatureC: {label: 'Temperatura', unit: '°C', icon: 'thermo'},
  humidityPct: {label: 'Humedad relativa', unit: '%', icon: 'drop'},
  pressureHpa: {label: 'Presión atmosférica', unit: 'hPa', icon: 'pressure'},
  windSpeedMs: {label: 'Velocidad del viento', unit: 'km/h', sourceUnit: 'm/s', icon: 'wind'},
  windDirectionDeg: {label: 'Dirección del viento', unit: '°', icon: 'compass'},
  uvIndex: {label: 'Índice UV', unit: '', icon: 'sun'}
};

export const dayMs = 24 * 60 * 60 * 1000;
export const limaDate = new Intl.DateTimeFormat('es-PE', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima'});
export const number = new Intl.NumberFormat('es-PE', {maximumFractionDigits: 1});
const limaParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

function localDateTime(ts) {
  const parts = Object.fromEntries(limaParts.formatToParts(ts).map(({type, value}) => [type, value]));
  const ms = ((ts % 1000) + 1000) % 1000;
  const time = [parts.hour, parts.minute, parts.second].join(':');
  return {
    date: [parts.year, parts.month, parts.day].join('-'),
    time: ms ? time + '.' + String(ms).padStart(3, '0') : time
  };
}

export function limaDay(ts) {
  return localDateTime(ts).date;
}

export function dayRange(from, to) {
  if (!from || !to || from > to) return null;
  const startTs = Date.parse(from + 'T00:00:00-05:00');
  const endTs = Date.parse(to + 'T23:59:59.999-05:00');
  if (!Number.isFinite(startTs) || !Number.isFinite(endTs)) return null;
  return {startTs, endTs};
}

export function readNumber(value) {
  if (typeof value === 'string' && value.trim()) value = Number(value);
  return Number.isFinite(value) ? value : null;
}

export function measurementValue(values, key) {
  const value = readNumber(values?.[station.keys[key]]);
  if (value === null) return null;
  switch (key) {
    case 'humidityPct': return value >= 0 && value <= 100 ? value : null;
    case 'pressureHpa': return value > 0 ? value : null;
    case 'windSpeedMs': return value >= 0 ? value * 3.6 : null;
    case 'windDirectionDeg': return value >= 0 && value <= 360 ? value % 360 : null;
    case 'uvIndex': return value >= 0 ? value : null;
    default: return value;
  }
}

export async function fetchStation(bounds, signal) {
  const url = new URL(station.endpoint, window.location.href);
  if (!bounds) {
    url.searchParams.set('mode', 'latest');
    return fetchPage(url, signal);
  }
  url.searchParams.set('endTs', bounds.endTs);
  const keys = new Set();
  const rows = [];
  let cursor = bounds.startTs;
  while (cursor <= bounds.endTs) {
    url.searchParams.set('startTs', cursor);
    const page = await fetchPage(url, signal);
    for (const key of page.keys) keys.add(key);
    for (const row of page.rows) rows.push(row);
    if (page.nextStartTs == null) break;
    if (!Number.isSafeInteger(page.nextStartTs) || page.nextStartTs <= cursor || page.nextStartTs > bounds.endTs) {
      throw new Error('Paginación de telemetría inválida');
    }
    cursor = page.nextStartTs;
  }
  return {keys: [...keys], rows};
}

async function fetchPage(url, signal) {
  const response = await fetch(url, {signal, cache: 'no-cache'});
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const {keys, rows, nextStartTs} = await response.json();
  if (!Array.isArray(keys) || !Array.isArray(rows)) throw new Error('Respuesta de telemetría inválida');
  return {keys, rows, nextStartTs};
}

function csvCell(value) {
  if (value == null) return '';
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim());
  const safe = /^[\s\uFEFF]*[=+\-@]/.test(text) && !numeric ? "'" + text : text;
  return /[;"\r\n]/.test(safe) ? '"' + safe.replaceAll('"', '""') + '"' : safe;
}

export function makeCsv({keys, rows}) {
  const columns = Object.entries(metrics).map(([key, metric]) => {
    const unit = metric.sourceUnit ?? metric.unit;
    return {key: station.keys[key], label: unit ? metric.label + ' (' + unit + ')' : metric.label};
  });
  const usedKeys = new Set(columns.map(column => column.key));
  const labels = new Set(['Fecha', 'Hora', ...columns.map(column => column.label)]);
  for (const key of keys) {
    if (usedKeys.has(key)) continue;
    let label = key;
    while (labels.has(label)) label = 'Telemetría · ' + label;
    columns.push({key, label});
    labels.add(label);
    usedKeys.add(key);
  }

  const lines = [['Fecha', 'Hora', ...columns.map(column => column.label)].map(csvCell).join(';')];
  for (const {timestamp, values} of rows) {
    const {date, time} = localDateTime(timestamp);
    const samples = columns.map(({key}) => Object.hasOwn(values, key) ? values[key] : '');
    lines.push([date, time, ...samples].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
