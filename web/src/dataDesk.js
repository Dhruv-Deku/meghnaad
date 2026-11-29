// Pure helpers for the console's Data desk. Every number comes from the server's records
// (GET /api/districts, GET /api/reports); nothing here invents data.
import { normName } from './mapLayers.js';

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const findDistrict = (districts, name) =>
  (districts ?? []).find((d) => normName(d.district) === normName(name)) ?? null;

/** JJAS rain per year, oldest first: [{ year, mm }]. */
export function yearSeries(rec) {
  return Object.entries(rec?.jjasByYear ?? {})
    .map(([y, mm]) => ({ year: Number(y), mm }))
    .filter((d) => d.mm != null)
    .sort((a, b) => a.year - b.year);
}

/** Where a normal year's rain falls: June to September each, and the other eight months together. */
export function rainShares(rec) {
  const m = rec?.monthlyNormalMm;
  if (!Array.isArray(m) || m.length !== 12) return null;
  const total = m.reduce((a, b) => a + (b ?? 0), 0);
  if (!total) return null;
  const parts = [5, 6, 7, 8].map((i) => ({ label: MONTHS[i], mm: m[i] ?? 0 }));
  const rest = total - parts.reduce((a, p) => a + p.mm, 0);
  return { total, parts: [...parts, { label: 'Other 8 months', mm: rest, rest: true }].map((p) => ({ ...p, pct: (p.mm / total) * 100 })) };
}

/** Gauges vs satellite per year: [{ year, imd, imerg }]. */
export function gaugeSatSeries(rec) {
  return Object.entries(rec?.satelliteVsGauges?.years ?? {})
    .map(([y, v]) => ({ year: Number(y), imd: v?.imdMm ?? null, imerg: v?.imergMm ?? null }))
    .filter((d) => d.imd != null || d.imerg != null)
    .sort((a, b) => a.year - b.year);
}

/** Districts ranked by a layer's number, highest first, with the chosen one kept in view. */
export function ranked(districts, layer, year, keep, n = 12) {
  const rows = (districts ?? [])
    .map((d) => ({ name: d.district, v: layer.get(d, year) }))
    .filter((r) => r.v != null && !Number.isNaN(Number(r.v)))
    .sort((a, b) => b.v - a.v)
    .map((r, i) => ({ ...r, rank: i + 1 }));
  const top = rows.slice(0, n);
  const mine = rows.find((r) => normName(r.name) === normName(keep));
  return { rows: mine && !top.includes(mine) ? [...top, mine] : top, total: rows.length, mine };
}

/** Equal-width bins over the values: [{ lo, hi, count }]. */
export function histogram(values, bins = 16) {
  const v = values.filter((x) => x != null && Number.isFinite(x));
  if (!v.length) return [];
  let lo = Math.min(...v);
  let hi = Math.max(...v);
  if (lo === hi) { lo -= 0.5; hi += 0.5; }
  const w = (hi - lo) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ lo: lo + i * w, hi: lo + (i + 1) * w, count: 0 }));
  for (const x of v) out[Math.min(bins - 1, Math.floor((x - lo) / w))].count += 1;
  return out;
}

export function median(values) {
  const v = values.filter((x) => x != null && Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** The district and its nearest neighbours by grid cell, the chosen one first. */
export function neighbours(districts, rec, n = 6) {
  const c = rec?.temperature?.cell;
  if (!c) return rec ? [rec] : [];
  const dist = (d) => {
    const k = d.temperature?.cell;
    return k ? (k[0] - c[0]) ** 2 + ((k[1] - c[1]) * Math.cos((c[0] * Math.PI) / 180)) ** 2 : Infinity;
  };
  return (districts ?? [])
    .filter((d) => d !== rec && d.jjasNormalMm && d.jjasByYear && Number.isFinite(dist(d)))
    .sort((a, b) => dist(a) - dist(b))
    .slice(0, n - 1)
    .reduce((acc, d) => acc.concat(d), [rec]);
}

/** Reports by kind, the way the map draws them: flagged (trust under 0.3), simulated, farmer. */
export function reportKinds(reports) {
  const out = { farmer: 0, simulated: 0, flagged: 0 };
  for (const r of reports ?? []) {
    if (r.trust != null && r.trust < 0.3) out.flagged += 1;
    else if (r.simulated) out.simulated += 1;
    else out.farmer += 1;
  }
  return out;
}

/** "14:00" for an hour index. */
export const hourLabel = (h) => `${String(h).padStart(2, '0')}:00`;
