// Everything the Megh Sabha needs for one decision: who, where, which crop, which date,
// live or replay mode, and the weather series around that date.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache, farmer, haversineKm, SERVER_DIR } from '../lib/data.js';
import { todayIST } from '../lib/live.js';
import { latestReport } from '../lib/reports.js';
import { addDays } from '../lib/calendar.js';
import { soilNear } from '../lib/soil.js';

export const CROPS = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'crops.json'), 'utf8')).crops;
export const QUESTIONS = ['sow', 'irrigate', 'spray', 'frost', 'harvest'];

export class InputError extends Error { constructor(m) { super(m); this.status = 400; this.expose = true; } }

let era5Map;
/** ERA5 day by date: { rain, tmax, tmin, et0, cloud, wdir } (Amreli point, 2010 to ~6 days ago). */
export function era5(date) {
  if (!era5Map) {
    const d = cache('era5-amreli.json')?.daily ?? { time: [] };
    era5Map = new Map(d.time.map((t, i) => [t, {
      rain: d.precipitation_sum[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i],
      et0: d.et0_fao_evapotranspiration[i], cloud: d.cloud_cover_mean?.[i], wdir: d.wind_direction_10m_dominant?.[i],
    }]));
  }
  return era5Map.get(date) ?? null;
}

export function buildContext({ farmerId = 'ramesh', crop, question = 'sow', date, lang, place: chosen } = {}) {
  const base = farmer(farmerId);
  // The place chosen in the app (search or GPS) replaces the demo farmer's village.
  const lat = Number(chosen?.lat), lon = Number(chosen?.lon);
  const own = Number.isFinite(lat) && Number.isFinite(lon) && lat > 6 && lat < 37.5 && lon > 68 && lon < 97.5
    ? { village: String(chosen.village ?? chosen.name ?? `${lat.toFixed(2)}, ${lon.toFixed(2)}`).slice(0, 80), lat, lon, district: chosen.district ? String(chosen.district) : base.district } : null;
  // Replays stay on the demo farmer's village (their records are Amreli's); a chosen place is for live days.
  const liveDay = (date ?? todayIST()) >= addDays(todayIST(), -1);
  const f = own && liveDay ? { ...base, ...own, name: 'Kisan' } : base;
  const cropKey = (crop ?? f.crop).toLowerCase();
  if (!CROPS[cropKey]) throw new InputError(`unknown crop "${crop}". Known: ${Object.keys(CROPS).join(', ')}`);
  if (!QUESTIONS.includes(question)) throw new InputError(`question must be one of ${QUESTIONS.join(', ')}`);
  const today = todayIST();
  const D = date ?? today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(D) || D > addDays(today, 1)) throw new InputError('date must be YYYY-MM-DD and not in the future');
  const mode = D >= addDays(today, -1) ? 'live' : 'replay';

  const report = latestReport(f.id, D);
  const place = report ? { village: report.village, lat: report.lat, lon: report.lon } : { village: f.village, lat: f.lat, lon: f.lon };
  return { farmer: f, crop: cropKey, rules: CROPS[cropKey], question, date: D, today, mode, report, place, lang: lang ?? f.lang };
}

/** Soil at a place: the nearest village in the 220k-village soil table, else the Amreli survey. */
export function soilAt(lat, lon) {
  const near = soilNear(lat, lon);
  if (near) return { village: near.village, texture: near.texture, clayPct: near.clayPct, fieldCapPct: near.fieldCapacityPct,
    wiltPct: near.wiltingPointPct, awcMm: near.awcMm, source: 'ISRIC SoilGrids 2.0 + Saxton & Rawls (2006)' };
  const v = cache('soil-amreli.json')?.villages ?? [];
  if (!v.length) return null;
  const s = [...v].sort((a, b) => haversineKm(lat, lon, a.lat, a.lon) - haversineKm(lat, lon, b.lat, b.lon))[0];
  const avg = (o) => { const xs = Object.values(o ?? {}).filter((x) => x != null); return xs.reduce((a, b) => a + b, 0) / xs.length; };
  const fc = avg(s.wv0033), wp = avg(s.wv1500);
  return { village: s.village, clayPct: avg(s.clay), fieldCapPct: fc, wiltPct: wp, awcMm: Math.round(((fc - wp) / 100) * 300) };
}
