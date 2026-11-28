// Soil texture (sand/silt/clay %) and field-capacity inputs for each demo village,
// from ISRIC SoilGrids 250 m. Feeds the Physics agent's soil-water bucket model.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CACHE = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'cache');
const { places } = JSON.parse(await readFile(join(CACHE, 'places-amreli.json'), 'utf8'));
const props = ['clay', 'sand', 'silt', 'soc', 'wv0033', 'wv1500'];
const out = [];

// SoilGrids masks built-up areas, so town-centre points come back null.
// Step outwards 1-3 km into the surrounding farmland until we get a value.
const OFFSETS = [[0, 0], [0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01], [0.02, 0.02], [-0.02, -0.02], [0.02, -0.02], [-0.02, 0.02], [0.03, 0], [-0.03, 0]];

async function query(lat, lon) {
  const q = new URLSearchParams({ lon, lat, value: 'mean' });
  props.forEach((x) => q.append('property', x));
  ['0-5cm', '5-15cm', '15-30cm'].forEach((d) => q.append('depth', d));
  const res = await fetch(`https://rest.isric.org/soilgrids/v2.0/properties/query?${q}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

for (const p of places) {
  let row = null;
  for (const [dLat, dLon] of OFFSETS) {
    const lat = +(p.lat + dLat).toFixed(4), lon = +(p.lon + dLon).toFixed(4);
    let j;
    try { j = await query(lat, lon); } catch (e) { console.log(`  ${p.village}: ${e.message}`); break; }
    await new Promise((r) => setTimeout(r, 1200)); // stay polite to the free API
    const r = { village: p.village, lat: p.lat, lon: p.lon, sampledAt: { lat, lon } };
    for (const layer of j.properties.layers) {
      const f = layer.unit_measure.d_factor;
      r[layer.name] = Object.fromEntries(layer.depths.map((d) => [d.label, d.values.mean == null ? null : d.values.mean / f]));
    }
    if (r.clay?.['0-5cm'] != null) { row = r; break; }
  }
  if (!row) { console.log(`  ${p.village}: no soil data nearby`); continue; }
  out.push(row);
  console.log(`  ${p.village}: clay ${row.clay['0-5cm']}%  sand ${row.sand['0-5cm']}%  field cap ${row.wv0033?.['0-5cm']}%`);
}

await writeFile(join(CACHE, 'soil-amreli.json'), JSON.stringify({
  source: 'ISRIC SoilGrids 2.0 (250 m), rest.isric.org, CC-BY 4.0',
  units: { clay: '%', sand: '%', silt: '%', soc: 'g/kg', wv0033: 'vol % at field capacity (33 kPa)', wv1500: 'vol % at wilting point (1500 kPa)' },
  fetchedAt: new Date().toISOString(), villages: out,
}));
console.log('saved soil-amreli.json');
