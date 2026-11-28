// Village search across every state in server/data/cache/villages/ (DataMeet, ODbL).
// Loads a state's file only when first asked, so startup stays fast.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR } from './data.js';

const DIR = join(SERVER_DIR, 'data', 'cache', 'villages');
const loaded = new Map();
const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z]+/g, ' ').trim();

export function statesAvailable() {
  const p = join(DIR, 'index.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { states: {}, total: 0 };
}

function state(code) {
  if (!loaded.has(code)) {
    const p = join(DIR, `${code}.json`);
    const rows = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).villages : [];
    loaded.set(code, rows.map((r) => ({ ...r, key: norm(r.name) })));
  }
  return loaded.get(code);
}

const FEAT_DIR = join(SERVER_DIR, 'data', 'cache', 'village-features');
const featMaps = new Map();

/** Land facts for a village by state + census code (or name), if computed. */
export function landFacts(code, censusCode, name) {
  if (!featMaps.has(code)) {
    const p = join(FEAT_DIR, `${code}.json`);
    const m = new Map();
    if (existsSync(p)) {
      const f = JSON.parse(readFileSync(p, 'utf8'));
      for (const r of f.rows) {
        const o = Object.fromEntries(f.fields.map((k, i) => [k, r[i]]));
        if (o.code) m.set(String(o.code), o);
        m.set(`n:${o.name}|${o.district}`, o);
      }
    }
    featMaps.set(code, m);
  }
  const m = featMaps.get(code);
  const o = (censusCode && m.get(String(censusCode))) || m.get(`n:${name}`) || null;
  return o && o.crop != null ? { croplandPct: o.crop, builtPct: o.built, elevM: o.elev, slopeDeg: o.slope, flatPct: o.flat } : null;
}

/** Exact names first, then prefix matches, then names containing the query. */
export function searchVillages(q, { state: code, district, limit = 10 } = {}) {
  const k = norm(q ?? '');
  if (k.length < 3) return [];
  const codes = code ? [code] : Object.keys(statesAvailable().states);
  const hits = [];
  for (const c of codes) {
    for (const v of state(c)) {
      if (district && v.district.toLowerCase() !== district.toLowerCase()) continue;
      const rank = v.key === k ? 0 : v.key.startsWith(k) ? 1 : v.key.includes(k) ? 2 : -1;
      if (rank >= 0) hits.push({ rank, state: c, name: v.name, district: v.district, sub: v.sub, code: v.code, lat: v.lat, lon: v.lon });
    }
  }
  return hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length).slice(0, limit)
    .map(({ rank, ...v }) => ({ ...v, land: landFacts(v.state, v.code, `${v.name}|${v.district}`) }));
}
