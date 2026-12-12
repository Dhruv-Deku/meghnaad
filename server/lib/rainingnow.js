// Where in India it is raining today. Every district whose IMD normal for this month is at least
// 30 mm (in December: Tamil Nadu, Kerala and their neighbours, the northeast monsoon) is checked
// against Open-Meteo's daily rain at its centroid, and the wettest come first.
import { cache } from './data.js';
import { fetchJson, todayIST } from './live.js';
import { nearestPlace } from './villages-india.js';

const MIN_NORMAL_MM = 30;
const CHUNK = 100;                       // Open-Meteo takes many points per request; keep URLs short
export const RAIN_SOURCE = 'Open-Meteo forecast API: today and yesterday are model analysis, tomorrow is forecast';

const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10);

/** The districts to check this month: { district, lat, lon, normalMm }. */
export function rainyBelt(month = Number(todayIST().slice(5, 7)) - 1) {
  const normals = cache('imd-district-normals.json')?.districts ?? {};
  const cents = cache('district-centroids.json')?.districts ?? {};
  return Object.entries(normals)
    // the IMD tables carry one placeholder row ("DATA NOT AVAILABLE, Jammu & Kashmir"): not a district to name on stage
    .filter(([name, d]) => cents[name] && !/^DATA NOT AVAILABLE/i.test(name) && (d.monthlyNormalMm?.[month] ?? 0) >= MIN_NORMAL_MM)
    .map(([name, d]) => ({ district: name, lat: cents[name][0], lon: cents[name][1], normalMm: d.monthlyNormalMm[month] }));
}

/** Wettest first: raining this hour, then today's rain, then yesterday's. */
export function rankWet(rows) {
  return rows
    .filter((r) => (r.nowMm ?? 0) > 0 || (r.todayMm ?? 0) >= 1 || (r.yesterdayMm ?? 0) >= 1)
    .sort((a, b) => ((b.nowMm ?? 0) > 0) - ((a.nowMm ?? 0) > 0) || (b.todayMm ?? 0) - (a.todayMm ?? 0) || (b.yesterdayMm ?? 0) - (a.yesterdayMm ?? 0));
}

const MAX_PLACES = 30;
const FRESH_MS = 10 * 60e3;
let last = null;       // the last good answer: { at, value }
let inflight = null;   // one Open-Meteo call shared by every request that arrives while it runs

/**
 * Many screens may ask at once (a hall of judges): they share one call, a good answer is kept 10 minutes, and when
 * Open-Meteo fails the last good answer is served, marked stale with its time.
 */
export async function rainingNow({ limit = 8 } = {}) {
  const cut = (v) => ({ ...v, places: v.places.slice(0, limit) });
  if (last && Date.now() - last.at < FRESH_MS) return cut(last.value);
  inflight ??= fetchBelt().finally(() => { inflight = null; });
  const v = await inflight;
  if (v.live) { last = { at: Date.now(), value: v }; return cut(v); }
  if (last) return { ...cut(last.value), stale: true, error: v.error };
  return cut(v);
}

/** Reset between tests. */
export const forgetRainingNow = () => { last = null; inflight = null; };

async function fetchBelt() {
  const limit = MAX_PLACES;
  const belt = rainyBelt();
  const base = { asOf: new Date().toISOString(), today: todayIST(), source: RAIN_SOURCE,
    belt: { districts: belt.length, rule: `IMD 1991-2020 normal for this month >= ${MIN_NORMAL_MM} mm` } };
  if (!belt.length) return { ...base, live: false, places: [] };
  try {
    const rows = [];
    for (let i = 0; i < belt.length; i += CHUNK) {
      const part = belt.slice(i, i + CHUNK);
      const p = new URLSearchParams({ latitude: part.map((d) => d.lat).join(','), longitude: part.map((d) => d.lon).join(','),
        daily: 'precipitation_sum', current: 'precipitation', past_days: 1, forecast_days: 2, timezone: 'Asia/Kolkata' });
      const j = await fetchJson(`https://api.open-meteo.com/v1/forecast?${p}`, 10000);
      const list = Array.isArray(j) ? j : [j];
      list.forEach((r, k) => {
        const rain = r.daily?.precipitation_sum ?? [];
        const at = (d) => rain[r.daily.time.indexOf(d)];
        const today = todayIST();
        const yesterday = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
        const tomorrow = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10);
        rows.push({ ...part[k], nowMm: round1(r.current?.precipitation), todayMm: round1(at(today)), yesterdayMm: round1(at(yesterday)), tomorrowMm: round1(at(tomorrow)) });
      });
    }
    const named = (r) => {
      const near = nearestPlace(r.lat, r.lon);
      return { ...r, place: near && near.km <= 25 ? near.name : null, state: near?.state ?? null };
    };
    const places = rankWet(rows).slice(0, limit).map(named);
    // A dry day across the belt: the districts where tomorrow's forecast brings rain, so the stage still has a story.
    const soon = rows.filter((r) => (r.tomorrowMm ?? 0) >= 5).sort((a, b) => b.tomorrowMm - a.tomorrowMm).slice(0, 5).map(named);
    return { ...base, live: true, checked: rows.length, places, soon };
  } catch (e) {
    return { ...base, live: false, error: `Open-Meteo did not answer (${e.message})`, places: [] };
  }
}
