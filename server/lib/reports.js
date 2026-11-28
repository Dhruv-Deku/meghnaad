// In-memory store of farmer rain reports. Starts with a deterministic set of SIMULATED
// reports on real Amreli villages (clearly flagged simulated:true) so the map and the
// Crowd agent have neighbours to compare against. New reports from /api/report are appended.
import { farmer, haversineKm } from './data.js';
import { villagesNear } from './villages.js';

export const SCENARIO = { date: '2025-06-16', note: 'Season Replay: monsoon onset week, Amreli' };

function rng(seed) {                         // mulberry32: same seed -> same demo every run
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seed() {
  const home = farmer('ramesh');
  const rand = rng(1806);
  const near = villagesNear(home.lat, home.lon, 25).filter((v) => v.name !== home.village);
  const picked = near.filter(() => rand() < 0.35).slice(0, 36);
  const out = picked.map((v, i) => {
    // Rain falls off with distance from a storm core north-east of Chital, about 17 km away.
    const core = haversineKm(v.lat, v.lon, 21.86, 71.36);
    const rainMm = Math.max(2, Math.round((32 - core * 0.9 + (rand() - 0.5) * 10) * 10) / 10);
    const minutes = 6 * 60 + Math.floor(rand() * 240);
    return {
      id: `seed-${i + 1}`, village: v.name, taluka: v.taluka, lat: v.lat, lon: v.lon, rainMm,
      ts: `${SCENARIO.date}T${String(Math.floor(minutes / 60) - 5).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00Z`,
      trust: Math.round((0.75 + rand() * 0.2) * 100) / 100, simulated: true,
    };
  });
  // One deliberately impossible report so the Crowd agent can be seen rejecting a fake.
  const fake = near[Math.floor(near.length / 2)];
  out.push({ id: 'seed-fake', village: fake.name, taluka: fake.taluka, lat: fake.lat, lon: fake.lon, rainMm: 200,
    ts: `${SCENARIO.date}T03:05:00Z`, trust: 0.05, simulated: true, flags: ['implausible_rate'] });
  return out;
}

const store = seed();

export const allReports = () => store;

export function addReport(r) {
  const entry = { id: `r-${Date.now().toString(36)}`, ts: new Date().toISOString(), simulated: false, ...r };
  store.push(entry);
  return entry;
}

/** Median of trusted neighbour reports within km, and how far this value sits from it. */
export function neighbourCheck(lat, lon, rainMm, km = 10) {
  const n = store.filter((r) => !r.flags?.length && !r.id.startsWith('r-') && haversineKm(lat, lon, r.lat, r.lon) <= km);
  if (!n.length || rainMm == null) return { neighbours: n.length, medianMm: null, trust: rainMm == null ? null : 0.6 };
  const s = n.map((r) => r.rainMm).sort((a, b) => a - b);
  const medianMm = s[Math.floor(s.length / 2)];
  const ratio = Math.max(rainMm, 1) / Math.max(medianMm, 1);
  const trust = Math.round(Math.max(0.05, 1 - Math.abs(Math.log(ratio)) / Math.log(4)) * 100) / 100;
  return { neighbours: n.length, medianMm, trust };
}
