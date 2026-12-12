// Farmer rain reports, grouped by the date they describe (today, or a replayed monsoon date).
// For monsoon replay dates the map starts with SIMULATED neighbour reports on real Amreli
// villages, interpolated from IMD's gauge grid for that exact day (flagged simulated:true),
// so the Crowd agent has realistic neighbours. New reports from /api/report are appended.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cache, farmer, haversineKm, SERVER_DIR } from './data.js';
import { villagesNear } from './villages.js';
import { todayIST } from './live.js';

function rng(seed) {                         // mulberry32: same seed -> same demo every run
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

/** Inverse-distance interpolation of the IMD grid at a point, or null if no data that day. */
export function imdAt(lat, lon, date) {
  const a = cache('imd-amreli-area.json');
  const grid = a?.days?.[date];
  if (!grid) return null;
  let num = 0, den = 0;
  a.lats.forEach((la, i) => a.lons.forEach((lo, j) => {
    const v = grid[i][j];
    const d = haversineKm(lat, lon, la, lo);
    if (v == null || d > 30) return;
    const w = 1 / Math.max(d, 1) ** 2;
    num += w * v; den += w;
  }));
  return den ? num / den : null;
}

function seedFor(date) {
  const home = farmer('ramesh');
  if (imdAt(home.lat, home.lon, date) == null) return [];          // only monsoon replay dates
  const rand = rng(hash(date));
  const near = villagesNear(home.lat, home.lon, 25).filter((v) => v.name !== home.village);
  const out = [];
  for (const v of near) {
    if (rand() > 0.35 || out.length >= 36) continue;
    const base = imdAt(v.lat, v.lon, date);
    if (base == null) continue;
    const noise = Math.exp((rand() - 0.5) * 0.5);                    // farmers' estimates scatter ±25%
    const minutes = 6 * 60 + Math.floor(rand() * 240);
    out.push({
      id: `seed-${date}-${out.length + 1}`, date, village: v.name, taluka: v.taluka, lat: v.lat, lon: v.lon,
      rainMm: Math.round(base * noise * 10) / 10,
      ts: `${date}T${String(Math.floor(minutes / 60) - 5).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00Z`,
      trust: Math.round((0.75 + rand() * 0.2) * 100) / 100, simulated: true,
    });
  }
  // One deliberately absurd report so the Crowd agent can be seen rejecting a fake.
  const fake = near[Math.floor(near.length / 2)];
  const typical = out.map((r) => r.rainMm).sort((a, b) => a - b)[Math.floor(out.length / 2)] ?? 10;
  out.push({ id: `seed-${date}-fake`, date, village: fake.name, taluka: fake.taluka, lat: fake.lat, lon: fake.lon,
    rainMm: Math.max(200, Math.round(typical * 5)), ts: `${date}T03:05:00Z`, trust: 0.05, simulated: true, flags: ['contradicts_neighbours'] });
  return out;
}

const seeds = new Map();
const live = [];

// Real reports outlive a restart: one JSON line each in state/reports.jsonl (a Docker volume in
// docker-compose.yml). Tests and MEGHNAAD_OFFLINE=1 keep them in memory only.
const STORE = process.env.REPORTS_FILE ?? join(SERVER_DIR, 'state', 'reports.jsonl');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';
if (persist && existsSync(STORE)) {
  for (const line of readFileSync(STORE, 'utf8').split('\n')) {
    try {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      // A later line with the same id is the same report, updated (a neighbour confirmed it): it replaces the first.
      const at = live.findIndex((x) => x.id === r.id);
      if (at >= 0) live[at] = r; else live.push(r);
    } catch { /* skip a torn line */ }
  }
}

export function reportsFor(date = todayIST()) {
  if (!seeds.has(date)) seeds.set(date, seedFor(date));
  return [...seeds.get(date), ...live.filter((r) => r.date === date)];
}

// About 1 km: a report sent from a phone's GPS shows the area, not the farmer's own field.
const coarse = (x) => (x == null ? x : Math.round(x * 100) / 100);

export function addReport(r) {
  const entry = { id: `r-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, ts: new Date().toISOString(), simulated: false, ...r };
  if (entry.source) Object.assign(entry, { lat: coarse(entry.lat), lon: coarse(entry.lon) });
  live.push(entry);
  if (live.length > 5000) live.shift();
  // Only reports from real phones are kept on disk: the console's own demo calls (often on a replayed 2015 day)
  // must not pile up on the demo map rehearsal after rehearsal.
  if (persist && entry.source) {
    try {
      mkdirSync(dirname(STORE), { recursive: true });
      appendFileSync(STORE, `${JSON.stringify(entry)}\n`);
    } catch (e) { console.error('report not saved to disk:', e.message); }
  }
  return entry;
}

// Who confirmed what, kept apart from the report so the public report never lists phone ids.
const confirmedBy = new Map();      // report id -> Set of confirmer ids
/**
 * A neighbour's answer to "did it rain at yours too?": counts yes and no once per neighbour. More yes than no marks
 * the report confirmed and raises its trust. Returns the updated report, or null if it is unknown.
 */
export function confirmReport(id, yes, by) {
  const r = live.find((x) => x.id === id);
  if (!r) return null;
  const seen = confirmedBy.get(id) ?? new Set();
  if (seen.has(by)) return r;
  seen.add(by);
  confirmedBy.set(id, seen);
  r.confirms = { yes: (r.confirms?.yes ?? 0) + (yes ? 1 : 0), no: (r.confirms?.no ?? 0) + (yes ? 0 : 1) };
  r.confirmed = r.confirms.yes > r.confirms.no;
  if (r.confirmed) r.trust = Math.max(r.trust ?? 0, 0.9);
  if (persist && r.source) {
    try { appendFileSync(STORE, `${JSON.stringify(r)}\n`); } catch (e) { console.error('confirmation not saved to disk:', e.message); }
  }
  return r;
}

/** Reports real people sent from the field or the judges' phones, newest first, over the last `days` days. */
export function realReports({ days = 7, source } = {}) {
  const from = new Date(Date.parse(todayIST()) - (days - 1) * 864e5).toISOString().slice(0, 10);
  return live.filter((r) => r.source && (!source || r.source === source) && r.date >= from).slice().reverse();
}

export function latestReport(farmerId, date) {
  return [...live].reverse().find((r) => r.farmerId === farmerId && r.date === date) ?? null;
}

/** Median of trusted neighbour reports within km, and how far rainMm sits from it. */
export function neighbourCheck(lat, lon, rainMm, date, km = 10, excludeId = null) {
  const n = reportsFor(date).filter((r) => r.id !== excludeId && !r.flags?.length && r.trust >= 0.35
    && haversineKm(lat, lon, r.lat, r.lon) <= km);
  if (!n.length || rainMm == null) return { neighbours: n.length, medianMm: median(n.map((r) => r.rainMm)), trust: rainMm == null ? null : 0.6 };
  const medianMm = median(n.map((r) => r.rainMm));
  const ratio = Math.max(rainMm, 1) / Math.max(medianMm, 1);
  const trust = Math.round(Math.max(0.05, 1 - Math.abs(Math.log(ratio)) / Math.log(4)) * 100) / 100;
  return { neighbours: n.length, medianMm, trust };
}

function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
