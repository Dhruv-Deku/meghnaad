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
  return hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length).slice(0, limit).map(({ rank, ...v }) => v);
}
