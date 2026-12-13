const pageSize = 1000;
const keyBatchSize = 25;
const retryableStatus = new Set([429, 502, 503, 504]);

async function readJson(origin, path, apiKey, params) {
  const url = new URL(path, origin);
  if (params) url.search = new URLSearchParams(params).toString();
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: {'X-Authorization': 'ApiKey ' + apiKey, Accept: 'application/json'},
      signal: AbortSignal.timeout(20000),
      redirect: 'error'
    });
    if (response.ok) return response.json();
    if (attempt >= 2 || !retryableStatus.has(response.status)) {
      throw new Error('ThingsBoard respondió HTTP ' + response.status);
    }

    const retryAfter = Number(response.headers.get('Retry-After'));
    const delay = Math.max(1000 * (attempt + 1), retryAfter * 1000 || 0);
    await response.body?.cancel();
    if (delay > 10000) throw new Error('ThingsBoard requiere una consulta posterior');
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}

function putReading(rows, key, timestamp, value) {
  if (!rows.has(timestamp)) rows.set(timestamp, Object.create(null));
  rows.get(timestamp)[key] = value;
}

function pointsFor(payload, key) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Respuesta de telemetría inválida');
  }
  if (!Object.hasOwn(payload, key)) return [];
  const points = payload[key];
  if (!Array.isArray(points) || points.some(point => !Number.isSafeInteger(point?.ts) || !Object.hasOwn(point, 'value'))) {
    throw new Error('Muestras de ThingsBoard inválidas');
  }
  return points;
}

async function readRangePage(read, path, keys, {startTs, endTs}, rows) {
  // Los márgenes de 1 ms incluyen ambos extremos aunque el proveedor use límites abiertos.
  const page = await read(path, {
    keys: keys.join(','), startTs: startTs - 1, endTs: endTs + 1,
    agg: 'NONE', orderBy: 'ASC', limit: pageSize
  });
  let through = endTs;
  for (const key of keys) {
    const points = pointsFor(page, key);
    let last = startTs - 1;
    for (const {ts, value} of points) {
      last = Math.max(last, ts);
      if (ts >= startTs && ts <= endTs) putReading(rows, key, ts, value);
    }
    if (points.length >= pageSize) through = Math.min(through, last);
  }
  if (through < startTs) throw new Error('ThingsBoard repitió una página de resultados');
  return through;
}

async function readDevice(env, bounds) {
  const origin = env.TB_ORIGIN || 'https://thingsboard.cloud';
  const path = '/api/plugins/telemetry/DEVICE/' + encodeURIComponent(env.TB_DEVICE_ID);
  const read = (resource, params) => readJson(origin, resource, env.TB_API_KEY, params);
  const reportedKeys = await read(path + '/keys/timeseries');
  if (!Array.isArray(reportedKeys) || reportedKeys.some(key => typeof key !== 'string' || !key || key.includes(','))) {
    throw new Error('Lista de variables de ThingsBoard inválida');
  }
  const keys = [...new Set(reportedKeys)].sort();
  const rows = new Map();
  let through = bounds?.endTs ?? Infinity;
  for (let offset = 0; offset < keys.length; offset += keyBatchSize) {
    const batch = keys.slice(offset, offset + keyBatchSize);
    const valuesPath = path + '/values/timeseries';
    if (bounds) {
      through = Math.min(through, await readRangePage(read, valuesPath, batch, bounds, rows));
    } else {
      const latest = await read(valuesPath, {keys: batch.join(',')});
      for (const key of batch) {
        for (const {ts, value} of pointsFor(latest, key)) putReading(rows, key, ts, value);
      }
    }
  }
  return {
    keys,
    rows: [...rows].filter(([timestamp]) => timestamp <= through)
      .sort(([a], [b]) => a - b).map(([timestamp, values]) => ({timestamp, values})),
    nextStartTs: bounds && through < bounds.endTs ? through + 1 : null
  };
}

export default {
  async fetch(request, env) {
    const siteOrigin = env.MAUP_ORIGIN || 'https://lzenaku.github.io';
    const allowedOrigin = request.headers.get('Origin');
    const headers = {'Access-Control-Allow-Origin': siteOrigin, Vary: 'Origin', 'Cache-Control': 'no-store'};
    const json = (body, status = 200) => Response.json(body, {status, headers});
    const url = new URL(request.url);
    if (url.pathname !== '/telemetria') return json({error: 'Ruta desconocida'}, 404);
    if (request.method !== 'GET') return json({error: 'Método no permitido'}, 405);
    if (allowedOrigin && allowedOrigin !== siteOrigin) return json({error: 'Origen no permitido'}, 403);
    if (!env.TB_DEVICE_ID || !env.TB_API_KEY) return json({error: 'Conexión con ThingsBoard pendiente'}, 503);

    let bounds;
    if (url.searchParams.get('mode') !== 'latest') {
      const start = url.searchParams.get('startTs') ?? '';
      const end = url.searchParams.get('endTs') ?? '';
      const startTs = Number(start);
      const endTs = Number(end);
      if (!/^\d+$/.test(start) || !/^\d+$/.test(end) || !Number.isSafeInteger(startTs)
        || !Number.isSafeInteger(endTs) || endTs < startTs || endTs >= 8.64e15) {
        return json({error: 'Rango de fechas inválido'}, 400);
      }
      bounds = {startTs, endTs};
    }
    try {
      return json(await readDevice(env, bounds));
    } catch (error) {
      console.warn('No se pudo consultar la telemetría:', error.message);
      return json({error: 'No se pudo completar la consulta con ThingsBoard'}, 502);
    }
  }
};
