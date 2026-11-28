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
