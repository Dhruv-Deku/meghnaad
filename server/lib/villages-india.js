// Village search across every state in server/data/cache/villages/ (DataMeet, ODbL).
// Loads a state's file only when first asked, so startup stays fast.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR } from './data.js';
import { villageSoil } from './soil.js';
import { lightningAt } from './lightning.js';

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
    .map(({ rank, ...v }) => ({ ...v, land: landFacts(v.state, v.code, `${v.name}|${v.district}`), soil: villageSoil(v.state, v.code, `${v.name}|${v.district}`),
      lightning: lightningAt(v.lat, v.lon)?.flashesPerKm2Year ?? null }));
}

// ---------- OpenStreetMap places: every other state, plus names in Indian scripts ----------
const OSM_DIR = join(SERVER_DIR, 'data', 'cache', 'villages-osm');
const osmLoaded = new Map();
const scriptKey = (s) => s.normalize('NFC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
const hasIndicScript = (s) => /[\u0900-\u0DFF]/.test(s);

export function osmStates() {
  const p = join(OSM_DIR, 'index.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : { states: {}, total: 0 };
}

function osmState(slug) {
  if (!osmLoaded.has(slug)) {
    const p = join(OSM_DIR, `${slug}.json`);
    const rows = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')).rows : [];
    osmLoaded.set(slug, rows.map(([name, local, district, lat, lon, place]) => ({
      name, local, district, lat, lon, place, key: norm(name),
      localKeys: local ? Object.values(local).map(scriptKey) : [],
    })));
  }
  return osmLoaded.get(slug);
}

/**
 * Search everywhere: DataMeet boundaries for the 9 states we have, OpenStreetMap places for the rest,
 * and Indian-script names (e.g. "चितल", "ಗುಂಡ್ಲುಪೇಟೆ") across all states.
 */
export function searchAll(q, { limit = 10 } = {}) {
  const query = String(q ?? '').trim();
  if (!query) return [];
  const script = hasIndicScript(query);
  const covered = new Set(Object.values(statesAvailable().states).map((s) => s.state));
  const out = script ? [] : searchVillages(query, { limit }).map((v) => ({ ...v, source: 'datameet' }));
  const k = script ? scriptKey(query) : norm(query);
  if (k.length < (script ? 2 : 3)) return out;
  const hits = [];
  for (const [slug, info] of Object.entries(osmStates().states)) {
    if (!script && covered.has(info.state)) continue;      // DataMeet already covers this state by name
    for (const v of osmState(slug)) {
      const keys = script ? v.localKeys : [v.key];
      const rank = keys.some((x) => x === k) ? 0 : keys.some((x) => x.startsWith(k)) ? 1 : -1;
      if (rank >= 0) hits.push({ rank, state: info.state, name: v.name, localNames: v.local, district: v.district, lat: v.lat, lon: v.lon, place: v.place, source: 'osm' });
    }
  }
  hits.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length);
  return [...out, ...hits.map(({ rank, ...v }) => v)].slice(0, limit);
}

/** The nearest village or town to a point (DataMeet states and OpenStreetMap everywhere), for "use my location". */
export function nearestPlace(lat, lon) {
  let best = null, bd = Infinity;
  const k = Math.cos((lat * Math.PI) / 180);
  const consider = (v, st) => {
    const d = (v.lat - lat) ** 2 + ((v.lon - lon) * k) ** 2;
    if (d < bd) { bd = d; best = { name: v.name, district: v.district ?? null, state: st, lat: v.lat, lon: v.lon }; }
  };
  for (const c of Object.keys(statesAvailable().states)) for (const v of state(c)) consider(v, c);
  for (const [slug, info] of Object.entries(osmStates().states)) for (const v of osmState(slug)) consider(v, info.state);
  return best ? { ...best, km: Math.round(Math.sqrt(bd) * 111.2 * 10) / 10 } : null;
}
