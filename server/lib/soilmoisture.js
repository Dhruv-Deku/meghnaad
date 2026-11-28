// Satellite soil moisture (ESA CCI v09.2, daily 0.25 deg, top few cm) for sowing seasons 2014-2024.
import { cache } from './data.js';

const SRC = 'ESA CCI Soil Moisture v09.2 COMBINED (satellite, daily, 0.25°)';
let decoded = null;

function district(name) {
  const c = cache('sm-districts.json');
  if (!c) return null;
  decoded ??= new Map();
  if (!decoded.has(name)) {
    const b64 = c.districts[name];
    decoded.set(name, b64 ? Buffer.from(b64, 'base64') : null);
  }
  return decoded.get(name);
}

/** Measured topsoil moisture (m3/m3) for a district on a date, plus the change over the previous 7 days. */
export function soilMoistureAt(districtName, date) {
  const c = cache('sm-districts.json');
  const bytes = district(districtName);
  if (!c || !bytes) return null;
  const val = (d) => { const i = c.dates.indexOf(d); return i < 0 || bytes[i] === 255 ? null : bytes[i] / 250; };
  const today = val(date);
  if (today == null) return null;
  const weekAgo = val(new Date(Date.parse(`${date}T00:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10));
  return { sm: Math.round(today * 1000) / 1000, change7d: weekAgo == null ? null : Math.round((today - weekAgo) * 1000) / 1000, source: `${SRC}, ${districtName} district mean` };
}

/**
 * How unusual today's topsoil moisture is: the share of earlier years (same district, same calendar
 * window of +/-3 days) that were drier. Only years BEFORE the date's year are used, so replays carry
 * no hindsight.
 */
export function soilMoisturePercentile(districtName, date) {
  const c = cache('sm-districts.json');
  const bytes = district(districtName);
  if (!c || !bytes) return null;
  const i = c.dates.indexOf(date);
  if (i < 0 || bytes[i] === 255) return null;
  const year = Number(date.slice(0, 4));
  const doy = (d) => Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${d.slice(0, 4)}-01-01T00:00:00Z`)) / 864e5);
  const target = doy(date);
  const past = [];
  c.dates.forEach((d, k) => {
    if (Number(d.slice(0, 4)) < year && Math.abs(doy(d) - target) <= 3 && bytes[k] !== 255) past.push(bytes[k]);
  });
  if (past.length < 15) return null;                       // need a few years of history first
  const below = past.filter((b) => b < bytes[i]).length;
  return { percentile: Math.round((100 * below) / past.length), years: new Set(c.dates.filter((d) => Number(d.slice(0, 4)) < year).map((d) => d.slice(0, 4))).size };
}
