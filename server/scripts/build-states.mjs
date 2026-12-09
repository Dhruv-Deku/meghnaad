// Builds web/public/india-states.json: the 36 states and union territories of India, each with the share of
// the last 30 monsoons (1996-2025) in which its districts' first sowing rain was followed by 15 or more dry
// days (the median of its districts' severePct30y in server/data/cache/imd-districts.json).
//
// Boundaries: DataMeet States/Admin2 (Survey of India boundaries), simplified first with mapshaper:
//   curl -LO https://github.com/datameet/maps/raw/master/States/Admin2.{shp,shx,dbf,prj,cpg}
//   npx mapshaper Admin2.shp -simplify 1.2% keep-shapes -rename-fields name=ST_NM \
//       -o format=geojson precision=0.001 india-states.geojson
// Then: node server/scripts/build-states.mjs path/to/india-states.geojson
//
// A district is placed in the state whose outline holds its centroid (server/data/cache/district-centroids.json).

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cache = join(here, '..', 'data', 'cache');
const src = process.argv[2];
if (!src) {
  console.error('usage: node build-states.mjs <simplified india-states.geojson>');
  process.exit(1);
}

const states = JSON.parse(readFileSync(src, 'utf8'));
const imd = JSON.parse(readFileSync(join(cache, 'imd-districts.json'), 'utf8'));
const centroids = JSON.parse(readFileSync(join(cache, 'district-centroids.json'), 'utf8')).districts;

const polygons = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const inPolygon = (x, y, poly) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h));
const holds = (feature, lon, lat) => polygons(feature.geometry).some((p) => inPolygon(lon, lat, p));

// Nearest outline vertex, for a centroid that falls just outside every simplified coast.
function nearest(lon, lat) {
  let best = null;
  let bestD = Infinity;
  for (const f of states.features) {
    for (const p of polygons(f.geometry)) {
      for (const [x, y] of p[0]) {
        const d = (x - lon) ** 2 + (y - lat) ** 2;
        if (d < bestD) { bestD = d; best = f; }
      }
    }
  }
  return bestD < 0.25 ? best : null; // within about 50 km
}

const byState = new Map(states.features.map((f) => [f.properties.name, []]));
let placed = 0;
let missing = 0;
for (const d of imd.districts) {
  const c = centroids[d.district];
  if (!c || d.severePct30y == null) { missing += 1; continue; }
  const [lat, lon] = c;
  const f = states.features.find((s) => holds(s, lon, lat)) ?? nearest(lon, lat);
  if (!f) { missing += 1; continue; }
  byState.get(f.properties.name).push(d.severePct30y);
  placed += 1;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

const round = (g) => {
  const r = (ring) => ring.map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
  return { type: 'MultiPolygon', coordinates: polygons(g).map((p) => p.map(r)) };
};

const out = {
  source: 'Boundaries: DataMeet States (Survey of India), CC BY 2.5 IN. Rain: IMD 0.25 deg gridded rainfall (Pai et al. 2014).',
  definition: 'Median, across the state\'s districts, of the share of the 1996-2025 monsoons whose first sowing rain was followed by 15 or more dry days.',
  states: states.features.map((f) => {
    const vals = byState.get(f.properties.name);
    return { name: f.properties.name, severePct30y: median(vals), districts: vals.length, geometry: round(f.geometry) };
  }),
};

writeFileSync(join(here, '..', '..', 'web', 'public', 'india-states.json'), JSON.stringify(out));
console.log(`${placed} districts placed, ${missing} without data`);
for (const s of [...out.states].sort((a, b) => (b.severePct30y ?? -1) - (a.severePct30y ?? -1))) {
  console.log(`${String(s.severePct30y ?? '-').padStart(3)}%  ${s.name} (${s.districts})`);
}
