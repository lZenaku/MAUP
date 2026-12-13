import {fetchStation, limaDate, measurementValue, metrics, number, station} from './datos-estacion.js';
import {initHistory} from './historial.js';

const skyUrl = 'https://api.open-meteo.com/v1/forecast?latitude=-16.409&longitude=-71.537&current=weather_code,cloud_cover,is_day&timezone=America%2FLima';
const refreshMs = 15 * 60 * 1000;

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

const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
const byId = id => document.getElementById(id);
const sky = byId('sky');
const skyStatus = byId('sky-status');
const stationStatus = byId('station-status');
const metricCards = new Map();
let lastStationTime;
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
  if (!station.endpoint) return;
  const message = byId('station-message');
  try {
    const {rows} = await fetchStation(null, AbortSignal.timeout(15000));
    const values = Object.assign(Object.create(null), ...rows.map(row => row.values));
    lastStationTime = rows.at(-1)?.timestamp;
    showMeasurements(values);
    stationStatus.dataset.state = lastStationTime ? 'online' : '';
    stationStatus.textContent = lastStationTime ? 'Datos disponibles' : 'En espera de lecturas';
    message.textContent = lastStationTime
      ? 'Última lectura · ' + limaDate.format(lastStationTime) + ' (hora de Perú)'
      : 'La estación aún no ha enviado mediciones.';
  } catch {
    stationStatus.dataset.state = '';
    stationStatus.textContent = lastStationTime ? 'Últimas lecturas disponibles' : 'Estación no disponible';
    message.textContent = lastStationTime
      ? 'No se pudieron actualizar las lecturas. Último registro · ' + limaDate.format(lastStationTime)
      : 'No se pudo consultar la estación. Volveremos a intentar automáticamente.';
  }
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
initHistory();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && Date.now() - lastRefresh >= refreshMs) refresh();
});
refresh();
setInterval(refresh, refreshMs);
