// Live data with a safety net: try the free API with a short timeout, remember the answer
// for an hour, and fall back to the cached file baked into the image if anything fails.
import { cache } from './data.js';

const memo = new Map();
const HOUR = 3600e3;
const UA = { 'User-Agent': 'MEGHNAAD/0.1 (hackathon prototype)' };

export async function fetchJson(url, ms = 5000) {
  const hit = memo.get(url);
  if (hit && Date.now() - hit.at < HOUR) return hit.data;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: UA });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    memo.set(url, { at: Date.now(), data });
    return data;
  } finally {
    clearTimeout(t);
  }
}

export const todayIST = () => new Date(Date.now() + 5.5 * HOUR).toISOString().slice(0, 10);

const offline = () => process.env.MEGHNAAD_OFFLINE === '1';

/** 15-day ensemble: { dates, models: { name: [[mm/day per member]] }, live, fetchedAt } */
export async function ensemble(lat, lon) {
  const models = ['ecmwf_ifs025', 'ecmwf_aifs025', 'gfs025'];
  if (!offline()) {
    try {
      const p = new URLSearchParams({ latitude: lat, longitude: lon, hourly: 'precipitation',
        models: models.join(','), forecast_days: 15, timezone: 'Asia/Kolkata' });
      const j = await fetchJson(`https://ensemble-api.open-meteo.com/v1/ensemble?${p}`);
      const dates = [...new Set(j.hourly.time.map((t) => t.slice(0, 10)))];
      const out = {};
      for (const [key, series] of Object.entries(j.hourly)) {
        if (key === 'time') continue;
        const model = key.includes('gefs') ? 'gfs025' : models.find((m) => key.includes(m));
        if (!model) continue;
        const daily = Object.fromEntries(dates.map((d) => [d, null]));
        series.forEach((v, i) => { if (v != null) { const d = j.hourly.time[i].slice(0, 10); daily[d] = (daily[d] ?? 0) + v; } });
        (out[model] ??= []).push(dates.map((d) => (daily[d] == null ? null : Math.round(daily[d] * 10) / 10)));
      }
      return { dates, models: out, live: true, fetchedAt: new Date().toISOString() };
    } catch { /* fall through to cache */ }
  }
  const c = cache('ensemble-amreli.json');
  return { dates: c.dates, models: c.models, live: false, fetchedAt: c.fetchedAt };
}

/** Daily forecast incl. past 7 days: { daily: {time, precipitation_sum, ...}, live, fetchedAt } */
export async function forecast(lat, lon) {
  if (!offline()) {
    try {
      const p = new URLSearchParams({ latitude: lat, longitude: lon,
        daily: 'precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,temperature_2m_max,temperature_2m_min,relative_humidity_2m_max,relative_humidity_2m_min,wind_speed_10m_max,cloud_cover_mean,wind_direction_10m_dominant',
        past_days: 7, forecast_days: 16, timezone: 'Asia/Kolkata' });
      const j = await fetchJson(`https://api.open-meteo.com/v1/forecast?${p}`);
      return { daily: j.daily, live: true, fetchedAt: new Date().toISOString() };
    } catch { /* fall through */ }
  }
  const c = cache('forecast-amreli.json');
  return { daily: c.daily, live: false, fetchedAt: c.fetchedAt };
}

/** NASA POWER daily IMERG + MERRA-2 for a point and date range (YYYY-MM-DD). */
export async function nasaPower(lat, lon, start, end) {
  if (!offline()) {
    try {
      const p = new URLSearchParams({ parameters: 'IMERG_PRECTOT,PRECTOTCORR', community: 'AG',
        latitude: lat, longitude: lon, start: start.replaceAll('-', ''), end: end.replaceAll('-', ''),
        format: 'JSON', 'time-standard': 'UTC' });
      const j = await fetchJson(`https://power.larc.nasa.gov/api/temporal/daily/point?${p}`, 6000);
      const im = j.properties.parameter.IMERG_PRECTOT, me = j.properties.parameter.PRECTOTCORR;
      const clean = (v) => (v == null || v < 0 ? null : Math.round(v * 10) / 10);
      const days = Object.keys(me).map((k) => ({ date: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}`, imergMm: clean(im[k]), merraMm: clean(me[k]) }));
      return { days, point: { lat, lon }, live: true };
    } catch { /* fall through */ }
  }
  const c = cache('nasa-power-amreli.json');
  return { days: c.days.filter((d) => d.date >= start && d.date <= end), point: c.place, live: false };
}
