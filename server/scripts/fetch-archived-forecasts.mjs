// Caches what the forecasts said on each replay date, so replays work offline in Docker.
//   node server/scripts/fetch-archived-forecasts.mjs
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { archivedForecast } from '../lib/live.js';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'cache', 'archived-forecasts.json');
const DATES = ['2025-05-22', '2025-06-23', '2025-06-27', '2024-06-25', '2024-06-29']; // replay scenario + dates discussed in docs/CONTRACT.md v3.3, so they replay offline
const CHITAL = { lat: 21.7402, lon: 71.2268 };

const out = { source: 'Open-Meteo Previous Runs API (archived ECMWF IFS 0.25 and NOAA GFS runs)' };
for (const d of DATES) {
  const f = await archivedForecast(CHITAL.lat, CHITAL.lon, d);
  if (!f) throw new Error(`no archived forecast for ${d}`);
  out[d] = { dates: f.dates, models: f.models };
  console.log(d, JSON.stringify(f.models));
}
await writeFile(OUT, JSON.stringify(out));
console.log('saved archived-forecasts.json');
