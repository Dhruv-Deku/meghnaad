// Village lookup over the 18,797 Gujarat villages (DataMeet, Census 2001 codes).
// Finds a village named inside a spoken sentence, and neighbours within N km.
import { cache, haversineKm } from './data.js';

const norm = (s) => s.toLowerCase().replace(/\bno\s*-?\s*\d+\b/g, '').replace(/[^a-z]+/g, ' ').trim();

let index = null;
function villages(district = 'Amreli') {
  if (!index) {
    const all = cache('gujarat-villages.json')?.villages ?? [];
    index = all.map((v) => ({ ...v, key: norm(v.name) })).filter((v) => v.key.length >= 4);
  }
  return district ? index.filter((v) => v.district === district) : index;
}

/** Returns { village, lat, lon, taluka, candidates } for the first village named in text, or null. */
export function findVillageInText(text, district = 'Amreli') {
  const t = ` ${norm(text)} `;
  const hits = villages(district).filter((v) => t.includes(` ${v.key} `));
  if (!hits.length) return null;
  // Prefer the longest name ("Kunkavav Nani" over "Kunkavav"), then list same-name villages as candidates.
  hits.sort((a, b) => b.key.length - a.key.length);
  const best = hits[0];
  const candidates = hits.filter((h) => h.key.split(' ')[0] === best.key.split(' ')[0]).map((h) => h.name);
  return { village: best.name, taluka: best.taluka, lat: best.lat, lon: best.lon, candidates };
}

/** Land facts for an Amreli village (cropland, elevation, slope, flat share), if computed. */
export function villageFacts(name) {
  const v = cache('amreli-village-features.json')?.villages ?? {};
  return Object.values(v).find((x) => x.name === name) ?? null;
}

export function villagesNear(lat, lon, km, district = 'Amreli') {
  return villages(district)
    .map((v) => ({ ...v, km: haversineKm(lat, lon, v.lat, v.lon) }))
    .filter((v) => v.km <= km)
    .sort((a, b) => a.km - b.km);
}
