// NASA GPM IMERG Final daily rain, district means for India (15 May - 31 Oct, 2001-2025).
import { cache } from './data.js';

const decoded = new Map();

/** District-mean satellite rain (mm) on a date, or null. */
export function imergAt(districtName, date) {
  const c = cache('imerg-districts.json');
  const d = c?.districts?.[districtName];
  if (!d) return null;
  if (!decoded.has(districtName)) decoded.set(districtName, Buffer.from(d.daily, 'base64'));
  const i = c.dates.indexOf(date);
  const b = i < 0 ? 255 : decoded.get(districtName)[i];
  return b === 255 ? null : b;
}
