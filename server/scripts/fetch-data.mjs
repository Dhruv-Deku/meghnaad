// Downloads every free, keyless data source MEGHNAAD needs and caches it in
// server/data/cache so the demo runs fully offline. Re-run any time:
//   node server/scripts/fetch-data.mjs
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, '..', 'data', 'cache');
const AMRELI = { name: 'Amreli', lat: 21.60, lon: 71.22 };
const TZ = 'Asia/Kolkata';

const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.now() - n * 864e5);

async function getJson(url, label) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 60_000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`${label}: HTTP ${res.status} ${await res.text()}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function save(name, data, source) {
  const body = { source, fetchedAt: new Date().toISOString(), ...data };
  const file = join(CACHE, name);
  const text = JSON.stringify(body);
  await writeFile(file, text);
  console.log(`  saved ${name}  ${(text.length / 1024).toFixed(1)} KB`);
}

// 1. Satellite agent: NASA POWER daily IMERG + MERRA-2 corrected precipitation.
//    time-standard=UTC is required, otherwise IMERG comes back as -999.
async function nasaPower() {
  const p = new URLSearchParams({
    parameters: 'IMERG_PRECTOT,PRECTOTCORR',
    community: 'AG',
    latitude: AMRELI.lat, longitude: AMRELI.lon,
    start: '20150101', end: iso(new Date()).replaceAll('-', ''),
    format: 'JSON', 'time-standard': 'UTC',
  });
  const j = await getJson(`https://power.larc.nasa.gov/api/temporal/daily/point?${p}`, 'NASA POWER');
  const imerg = j.properties.parameter.IMERG_PRECTOT;
  const merra = j.properties.parameter.PRECTOTCORR;
  const clean = (v) => (v == null || v < 0 ? null : +v.toFixed(2));
  const days = Object.keys(imerg).map((k) => ({
    date: `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}`,
    imergMm: clean(imerg[k]),
    merraMm: clean(merra[k]),
  }));
  await save('nasa-power-amreli.json', { place: AMRELI, units: 'mm/day', days },
    'NASA POWER (GPM IMERG_PRECTOT, MERRA-2 PRECTOTCORR), power.larc.nasa.gov');
}

// 2. Physics agent: 15-day ensemble (ECMWF IFS, ECMWF AIFS, NOAA GFS), summed to
//    daily totals per member so the Referee can count dry members per day.
async function ensemble() {
  const models = ['ecmwf_ifs025', 'ecmwf_aifs025', 'gfs025'];
  const p = new URLSearchParams({
    latitude: AMRELI.lat, longitude: AMRELI.lon,
    hourly: 'precipitation', models: models.join(','),
    forecast_days: 15, timezone: TZ,
  });
  const j = await getJson(`https://ensemble-api.open-meteo.com/v1/ensemble?${p}`, 'Ensemble');
  const times = j.hourly.time;
  const out = {};
  for (const [key, series] of Object.entries(j.hourly)) {
    if (key === 'time') continue;
    // GFS members come back suffixed "ncep_gefs025", not "gfs025".
    const model = key.includes('gefs') ? 'gfs025' : models.find((m) => key.includes(m)) ?? 'unknown';
    const daily = {};
    series.forEach((v, i) => {
      const d = times[i].slice(0, 10);
      if (v != null) daily[d] = (daily[d] ?? 0) + v;
    });
    (out[model] ??= []).push(Object.values(daily).map((v) => +v.toFixed(1)));
  }
  const dates = [...new Set(times.map((t) => t.slice(0, 10)))];
  // GEFS 0.25 only runs 10 days, so trailing days have no GFS members.
  const summary = Object.fromEntries(Object.entries(out).map(([m, members]) => [m, members.length]));
  console.log('  ensemble members:', summary);
  await save('ensemble-amreli.json', { place: AMRELI, units: 'mm/day', dates, models: out },
    'Open-Meteo Ensemble API (ECMWF IFS 0.25, ECMWF AIFS 0.25, NOAA GFS 0.25)');
}

// 3. Soil-water model inputs: evapotranspiration, soil moisture, temperatures (frost for jeera).
async function forecast() {
  const p = new URLSearchParams({
    latitude: AMRELI.lat, longitude: AMRELI.lon,
    daily: 'precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration,temperature_2m_max,temperature_2m_min,relative_humidity_2m_max,relative_humidity_2m_min,wind_speed_10m_max,cloud_cover_mean,wind_direction_10m_dominant',
    hourly: 'soil_moisture_0_to_1cm,soil_moisture_3_to_9cm,soil_moisture_9_to_27cm',
    past_days: 7, forecast_days: 16, timezone: TZ,
  });
  const j = await getJson(`https://api.open-meteo.com/v1/forecast?${p}`, 'Forecast');
  // Hourly soil moisture -> daily mean to keep the cache small.
  const soil = {};
  j.hourly.time.forEach((t, i) => {
    const d = t.slice(0, 10);
    const row = (soil[d] ??= { n: 0, s0: 0, s3: 0, s9: 0 });
    row.n++;
    row.s0 += j.hourly.soil_moisture_0_to_1cm[i] ?? 0;
    row.s3 += j.hourly.soil_moisture_3_to_9cm[i] ?? 0;
    row.s9 += j.hourly.soil_moisture_9_to_27cm[i] ?? 0;
  });
  const soilDaily = Object.entries(soil).map(([date, r]) => ({
    date, m0_1: +(r.s0 / r.n).toFixed(3), m3_9: +(r.s3 / r.n).toFixed(3), m9_27: +(r.s9 / r.n).toFixed(3),
  }));
  await save('forecast-amreli.json',
    { place: AMRELI, units: j.daily_units, daily: j.daily, soilDaily, soilUnits: 'm3/m3' },
    'Open-Meteo Forecast API (best-match models), soil moisture m3/m3');
}

// 4. Time Machine: ERA5 reanalysis daily history, 2010 to ~6 days ago (ERA5 lag).
async function era5() {
  const p = new URLSearchParams({
    latitude: AMRELI.lat, longitude: AMRELI.lon,
    start_date: '2010-01-01', end_date: iso(daysAgo(6)),
    daily: 'precipitation_sum,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration,cloud_cover_mean,wind_direction_10m_dominant',
    models: 'era5', timezone: TZ,
  });
  const j = await getJson(`https://archive-api.open-meteo.com/v1/archive?${p}`, 'ERA5');
  await save('era5-amreli.json', { place: AMRELI, units: j.daily_units, daily: j.daily },
    'ERA5 reanalysis (ECMWF/Copernicus) via Open-Meteo Archive API');
}

// 5. Crowd agent: real village/town coordinates in Amreli district (geocoded),
//    used to place the seeded demo reports.
async function places() {
  const names = ['Amreli', 'Lathi', 'Babra', 'Bagasara', 'Dhari', 'Kunkavav', 'Lilia', 'Savarkundla',
    'Rajula', 'Jafrabad', 'Khambha', 'Chalala', 'Damnagar', 'Vadia', 'Chital', 'Mota Ankadiya',
    'Jalia', 'Gavadka', 'Chakkargadh', 'Fatepur', 'Monpur', 'Bhurakhiya', 'Ishwariya', 'Babapur'];
  const found = [];
  for (const name of names) {
    const p = new URLSearchParams({ name, count: 10, country_code: 'IN', language: 'en' });
    const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${p}`, `geocode ${name}`);
    const hit = (j.results ?? []).find((r) => r.admin1 === 'Gujarat' && /Amreli/i.test(r.admin2 ?? ''));
    if (hit) found.push({ village: hit.name, lat: +hit.latitude.toFixed(4), lon: +hit.longitude.toFixed(4), district: hit.admin2 });
    else console.log(`  (no Amreli-district match for ${name})`);
  }
  await save('places-amreli.json', { places: found }, 'Open-Meteo Geocoding API (GeoNames)');
}

await mkdir(CACHE, { recursive: true });
for (const [label, fn] of [['NASA POWER', nasaPower], ['Ensemble', ensemble], ['Forecast', forecast], ['ERA5', era5], ['Places', places]]) {
  console.log(`> ${label}`);
  try { await fn(); } catch (e) { console.error(`  FAILED: ${e.message.slice(0, 300)}`); }
}
