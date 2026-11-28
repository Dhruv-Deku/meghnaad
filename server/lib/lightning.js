// Lightning flash density at any point in India (NASA TRMM LIS 0.1 deg climatology, 1998-2013).
import { cache } from './data.js';

export function lightningAt(lat, lon) {
  const g = cache('lightning-grid.json');
  if (!g) return null;
  const i = Math.round((lat - g.lat0) / g.res), j = Math.round((lon - g.lon0) / g.res);
  const v = g.values[i]?.[j];
  if (v == null) return null;
  const med = cache('lightning-districts.json')?.indiaMedianFlashesPerKm2Year;
  return { flashesPerKm2Year: v, indiaMedian: med ?? null, vsIndia: med ? Math.round((v / med) * 10) / 10 : null,
    source: 'NASA TRMM LIS 0.1 deg climatology (1998-2013)' };
}
