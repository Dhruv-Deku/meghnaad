// Village soil (SoilGrids 2.0 + Saxton & Rawls 2006) for 220k villages in 9 states.
// soilNear() finds the closest village with soil data, using a 0.1 degree grid so lookups stay fast.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR, haversineKm } from './data.js';

const DIR = join(SERVER_DIR, 'data', 'cache', 'village-soil');
let grid = null, byCode = null;
const cell = (lat, lon) => `${Math.floor(lat * 10)}:${Math.floor(lon * 10)}`;

function load() {
  if (grid) return;
  grid = new Map(); byCode = new Map();
  if (!existsSync(DIR)) return;
  const coords = new Map();                                   // village coordinates come from the village index
  const vdir = join(SERVER_DIR, 'data', 'cache', 'villages');
  for (const f of readdirSync(DIR)) {
    const state = f.replace('.json', '');
    const vf = join(vdir, f);
    if (existsSync(vf)) for (const v of JSON.parse(readFileSync(vf, 'utf8')).villages) coords.set(`${state}|${v.code}|${v.name}|${v.district}`, v);
    const s = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
    for (const r of s.rows) {
      const o = Object.fromEntries(s.fields.map((k, i) => [k, r[i]]));
      if (o.awcMm == null) continue;
      const v = coords.get(`${state}|${o.code}|${o.name}|${o.district}`);
      const rec = { state, ...o, lat: v?.lat, lon: v?.lon };
      if (o.code) byCode.set(`${state}|${o.code}`, rec);
      byCode.set(`${state}|n:${o.name}|${o.district}`, rec);
      if (v) {
        const k = cell(v.lat, v.lon);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(rec);
      }
    }
  }
}

const shape = (r) => r && { village: r.name, district: r.district, texture: r.texture, clayPct: r.clayPct, sandPct: r.sandPct,
  siltPct: r.siltPct, organicCarbonPct: r.ocPct, fieldCapacityPct: r.fcPct, wiltingPointPct: r.wpPct, awcMm: r.awcMm };

/** Soil of a village found by search (state code + census code, or name|district). */
export function villageSoil(state, code, nameDistrict) {
  load();
  return shape((code && byCode.get(`${state}|${code}`)) || byCode.get(`${state}|n:${nameDistrict}`) || null);
}

/** Soil of the nearest village with data, within maxKm. */
export function soilNear(lat, lon, maxKm = 15) {
  load();
  let best = null, bestKm = Infinity;
  const [ci, cj] = [Math.floor(lat * 10), Math.floor(lon * 10)];
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
    for (const r of grid.get(`${ci + di}:${cj + dj}`) ?? []) {
      const d = haversineKm(lat, lon, r.lat, r.lon);
      if (d < bestKm) { best = r; bestKm = d; }
    }
  }
  return best && bestKm <= maxKm ? { ...shape(best), km: Math.round(bestKm * 10) / 10 } : null;
}
