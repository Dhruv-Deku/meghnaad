// Builds the "live monsoon of India" layer: a ~1 degree grid of points inside India,
// each tagged with its district, plus the 16-day Open-Meteo forecast for every point.
// Run after build-geo.py:  node server/scripts/fetch-india-grid.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = join(ROOT, 'server', 'data', 'cache');
const STEP = 1.0;
const BATCH = 100;

const districts = JSON.parse(await readFile(join(ROOT, 'web', 'public', 'india-districts.json'), 'utf8')).features;

// Ray-casting point-in-polygon over (Multi)Polygon rings.
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function inPolygon(x, y, poly) {
  return inRing(x, y, poly[0]) && !poly.slice(1).some((hole) => inRing(x, y, hole));
}
function districtAt(lon, lat) {
  for (const f of districts) {
    const g = f.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    if (polys.some((p) => inPolygon(lon, lat, p))) return f.properties.district;
  }
  return null;
}

const points = [];
for (let lat = 6.5; lat <= 36.5; lat += STEP) {
  for (let lon = 68.5; lon <= 97.5; lon += STEP) {
    const district = districtAt(lon, lat);
    if (district) points.push({ lat, lon, district });
  }
}
console.log(`${points.length} grid points inside India`);

let dates = null;
for (let i = 0; i < points.length; i += BATCH) {
  const chunk = points.slice(i, i + BATCH);
  const p = new URLSearchParams({
    latitude: chunk.map((c) => c.lat).join(','),
    longitude: chunk.map((c) => c.lon).join(','),
    daily: 'precipitation_sum,precipitation_probability_max,temperature_2m_min',
    forecast_days: 16, timezone: 'Asia/Kolkata',
  });
  const res = await fetch(`https://api.open-meteo.com/v1/forecast?${p}`);
  if (!res.ok) throw new Error(`HTTP ${res.status} ${await res.text()}`);
  const arr = await res.json();
  (Array.isArray(arr) ? arr : [arr]).forEach((r, k) => {
    dates ??= r.daily.time;
    Object.assign(chunk[k], {
      rainMm: r.daily.precipitation_sum.map((v) => (v == null ? null : +v.toFixed(1))),
      probPct: r.daily.precipitation_probability_max,
      tminC: r.daily.temperature_2m_min.map((v) => (v == null ? null : Math.round(v))),
    });
  });
  console.log(`  fetched ${Math.min(i + BATCH, points.length)}/${points.length}`);
  await new Promise((r) => setTimeout(r, 1500));
}

const text = JSON.stringify({
  source: 'Open-Meteo Forecast API; district from geoBoundaries IND ADM2',
  fetchedAt: new Date().toISOString(), step: STEP, dates, points,
});
await writeFile(join(CACHE, 'india-grid.json'), text);
console.log(`saved india-grid.json ${(text.length / 1024).toFixed(0)} KB`);
