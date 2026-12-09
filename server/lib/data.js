// Loads the cached open datasets in server/data/cache once and keeps them in memory.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(SERVER_DIR, 'data', 'cache');
const loaded = new Map();

export function cache(name) {
  if (!loaded.has(name)) {
    const file = join(CACHE, name);
    loaded.set(name, existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
  }
  return loaded.get(name);
}

// Demo farmers. Ramesh is the golden-path farmer from docs/TEAM-GUIDE.md.
export const FARMERS = {
  ramesh: { id: 'ramesh', name: 'Ramesh', village: 'Chital', district: 'Amreli', state: 'Gujarat', lat: 21.7402, lon: 71.2268, crop: 'groundnut', lang: 'hi-IN' },
};

export function farmer(id) {
  return FARMERS[id] ?? { ...FARMERS.ramesh, id: id || 'guest', name: 'Kisan' };
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  const r = (d) => (d * Math.PI) / 180;
  const a = Math.sin(r(lat2 - lat1) / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
