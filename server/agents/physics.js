// Physics agent: soil-water bucket from measured rain and evaporation, plus the risk of a
// 10-day dry spell. Live mode counts it across 133 ensemble forecast runs; replay mode
// uses the IMD climate record for this cell (we have no archived forecast for old dates).
import { cache } from '../lib/data.js';
import { ensemble, archivedForecast } from '../lib/live.js';
import { addDays } from '../lib/calendar.js';
import { soilAt } from './context.js';
import { villageFacts } from '../lib/villages.js';
import { soilMoistureAt, soilMoisturePercentile } from '../lib/soilmoisture.js';

const DRY_MM = 2.5, DRY_RUN = 10, DRY_RUN_PLAN = 14, WET_MM = 2.5;
const SRC_PLAN = 'ICAR-CRIDA/JAU Agriculture Contingency Plan, Amreli (2 weeks under 2.5 mm/day)';
const SRC_ARCH = 'Open-Meteo Previous Runs API (archived model runs)';
const MODEL_NAME = { ecmwf_ifs025: 'ECMWF', gfs_seamless: 'NOAA GFS' };
const SRC_ENS = 'Open-Meteo Ensemble API (ECMWF IFS, ECMWF AIFS, NOAA GFS)';
const SRC_ERA5 = 'ERA5 reanalysis via Open-Meteo';
const SRC_SOIL = 'ISRIC SoilGrids 2.0';
const SRC_IMD = 'IMD 0.25° gridded rainfall, false-start analysis';

// Replay test for "this archived 7-day run shows a dry spell": all 7 days under 2.5 mm, the closest
// match to the live rule. backtest.py found 7-day runs give no measurable gain in seed saved (the
// dry spells that kill seed mostly start after day 7), so replays mirror the live rule, nothing more.
const FORECAST_DRY = (s) => longestDryRun(s) >= 7;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Median monsoon onset (>= 20 mm over 3 days after 20 May, build-imd.py) over the 30 monsoons
 * before `year`, as YYYY-MM-DD. Waiting for it cut lost sowings from 27.1% to 25.0% on 2015-2025
 * at 194 places, chosen on 1995-2014 (backtest-soil.py). Other districts use the all-years median.
 */
export function usualOnset(district, year) {
  const amreli = cache('imd-amreli.json');
  let days = null;
  if (district === 'Amreli' && amreli) {
    const o = amreli.years.filter((y) => y.year >= year - 30 && y.year < year && y.onset)
      .map((y) => (Date.parse(y.onset) - Date.parse(`${y.year}-05-20`)) / 864e5).sort((a, b) => a - b);
    if (o.length) days = Math.trunc(o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2);
  } else {
    days = Object.values(cache('imd-districts.json')?.districts ?? {}).find((d) => d.district === district)?.medianOnsetDaysAfter20May ?? null;
  }
  return days == null ? null : addDays(`${year}-05-20`, days);
}

/** Longest run of consecutive dry days in a daily series (nulls end a run). */
export function longestDryRun(days) {
  let best = 0, run = 0;
  for (const v of days) { run = v != null && v < DRY_MM ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/** Share of ensemble members (in %) meeting a test. */
export function memberPct(models, test) {
  const members = Object.values(models).flat();
  const usable = members.filter((m) => m.filter((v) => v != null).length >= DRY_RUN);
  if (!usable.length) return { pct: null, n: 0 };
  return { pct: Math.round((100 * usable.filter(test).length) / usable.length), n: usable.length };
}

export async function physicsAgent(ctx) {
  const { place, date, mode, report, rules } = ctx;
  const soil = soilAt(place.lat, place.lon);
  const awc = soil?.awcMm ?? 40;

  // Daily weather for the 30 days before the decision day.
  const { fc } = ctx;
  const dayData = ctx.day;

  let bucket = 0, rain14 = 0;
  for (let k = 30; k >= 1; k--) {
    const d = addDays(date, -k);
    const w = dayData(d);
    if (!w) continue;
    const loss = (w.et0 ?? 5) * (bucket / awc);          // drier soil evaporates less
    bucket = clamp(bucket + (w.rain ?? 0) - loss, 0, awc);
    if (k <= 13) rain14 += w.rain ?? 0;
  }
  const todayRain = report?.rainMm ?? dayData(date)?.rain ?? 0;
  bucket = clamp(bucket + todayRain, 0, awc);
  rain14 += todayRain;
  const soilPct = Math.round((100 * bucket) / awc);

  const numbers = [
    { label: 'Soil water (root zone)', value: soilPct, unit: '%', source: `Bucket model: ${ctx.rainSource ?? SRC_ERA5} rain + evaporation, capacity ${awc} mm (${soil?.texture ?? 'soil'} at ${soil?.village ?? 'nearest village'}) from ${soil?.source ?? SRC_SOIL}` },
    { label: 'Rain, last 14 days', value: Math.round(rain14), unit: 'mm', source: `${ctx.rainSource ?? SRC_ERA5}${report ? ' + farmer report' : ''}` },
  ];

  // Two dry-spell definitions: our cautious 10 days for new seed, and the Amreli
  // contingency plan's 14 days (two weeks under 2.5 mm/day).
  let dryRiskPct = null, dryRisk14Pct = null, rainChance3 = null, rainChance5 = null, members = 0, outlook = null, basis;
  let forecastThen = null;
  // The number the Referee may act on. Live: the ensemble risk. Replay: only a forecast made that
  // day; the share of past false starts is shown but never acted on (see FORECAST_DRY above).
  let decisionRiskPct = null, decisionBasis = null;
  if (mode === 'live') {
    const ens = await ensemble(place.lat, place.lon);
    const from = Math.max(0, ens.dates.indexOf(date));
    const models = Object.fromEntries(Object.entries(ens.models).map(([m, mem]) => [m, mem.map((s) => s.slice(from))]));
    const dry = memberPct(models, (s) => longestDryRun(s) >= DRY_RUN);
    const dry14 = memberPct(models, (s) => longestDryRun(s) >= DRY_RUN_PLAN);
    const wet3 = memberPct(models, (s) => s.slice(0, 3).some((v) => v >= WET_MM));
    const wet5 = memberPct(models, (s) => s.slice(0, 5).some((v) => v >= WET_MM));
    dryRiskPct = dry.pct; dryRisk14Pct = dry14.pct; rainChance3 = wet3.pct; rainChance5 = wet5.pct; members = dry.n;
    decisionRiskPct = dryRiskPct; decisionBasis = 'ensemble';
    basis = `${members} forecast runs`;
    const src = `${SRC_ENS} (${ens.live ? 'live' : `cached ${ens.fetchedAt?.slice(0, 10)}`})`;
    if (rules.rainfed) {
      numbers.push({ label: '10-day dry-spell risk', value: dryRiskPct, unit: '%', source: `${src}, ${members} members` });
      numbers.push({ label: '14-day dry-spell risk (Amreli plan)', value: dryRisk14Pct, unit: '%', source: `${src}; definition from ${SRC_PLAN}` });
    }
    numbers.push({ label: 'Rain chance, next 3 days', value: rainChance3, unit: '%', source: src });

    const i = Math.max(0, fc.daily.time.indexOf(date));
    const next = (k, n = 3) => fc.daily[k].slice(i, i + n).filter((v) => v != null);
    outlook = {
      tminC: Math.min(...next('temperature_2m_min')), tmaxC: Math.max(...next('temperature_2m_max')),
      rhMaxPct: Math.max(...next('relative_humidity_2m_max')), windMaxKmh: Math.max(...next('wind_speed_10m_max', 2)),
    };
    numbers.push({ label: 'Coldest night, next 3 days', value: outlook.tminC, unit: '°C', source: `Open-Meteo Forecast API (${fc.live ? 'live' : 'cached'})` });
  } else {
    const year = Number(date.slice(0, 4));
    const imd = cache('imd-amreli.json');
    const past = imd.years.filter((y) => y.year >= year - 30 && y.year < year);
    dryRiskPct = Math.round((100 * past.filter((y) => y.falseStart).length) / past.length);
    dryRisk14Pct = Math.round((100 * past.filter((y) => y.falseStart && y.dryDays >= DRY_RUN_PLAN).length) / past.length);
    basis = `${past.length} past monsoons`;
    numbers.push({ label: '10-day dry-spell risk', value: dryRiskPct, unit: '%', source: `${SRC_IMD}: share of the ${past.length} monsoons before ${year} whose sowing rain was followed by 10+ dry days` });
    numbers.push({ label: '14-day dry-spell risk (Amreli plan)', value: dryRisk14Pct, unit: '%', source: `${SRC_IMD}, same years, 14+ dry days; definition from ${SRC_PLAN}` });

    // From 2024 the models' own archived runs tell us what the forecast said that day.
    const arch = await archivedForecast(place.lat, place.lon, date);
    if (arch) {
      const runs = Object.entries(arch.models).filter(([, s]) => s.every((v) => v != null));
      if (runs.length) {
        const src = `${SRC_ARCH} (${arch.live ? 'live' : 'cached'})`;
        forecastThen = Object.fromEntries(runs.map(([m, s]) => [m, { weekMm: Math.round(s.reduce((a, b) => a + b, 0) * 10) / 10, dryDays: longestDryRun(s) }]));
        rainChance3 = Math.round((100 * runs.filter(([, s]) => s.slice(0, 3).some((v) => v >= WET_MM)).length) / runs.length);
        rainChance5 = Math.round((100 * runs.filter(([, s]) => s.slice(0, 5).some((v) => v >= WET_MM)).length) / runs.length);
        decisionRiskPct = Math.round((100 * runs.filter(([, s]) => FORECAST_DRY(s)).length) / runs.length);
        decisionBasis = 'forecast_that_day';
        for (const [m, f] of Object.entries(forecastThen)) {
          numbers.push({ label: `Forecast made that day: ${MODEL_NAME[m] ?? m}, next 7 days`, value: f.weekMm, unit: 'mm', source: src });
        }
      }
    }
    const w = dayData(date);
    if (w) outlook = { tminC: w.tmin, tmaxC: w.tmax };
    // Measured, not modelled: what the satellites saw in the topsoil that day (2014-2024 sowing seasons).
    const sat = soilMoistureAt(ctx.farmer.district ?? 'Amreli', date);
    if (sat) {
      numbers.push({ label: 'Satellite topsoil moisture', value: sat.sm, unit: 'm³/m³', source: sat.source });
      if (sat.change7d != null) numbers.push({ label: 'Change over the last 7 days', value: sat.change7d, unit: 'm³/m³', source: sat.source });
      const pct = soilMoisturePercentile(ctx.farmer.district ?? 'Amreli', date);
      if (pct) numbers.push({ label: `Wetter than this share of the previous ${pct.years} years (same week)`, value: pct.percentile, unit: '%', source: `${sat.source}; earlier years only, no hindsight` });
    }
  }

  // Rainfed crops need rain-filled soil; irrigated rabi crops are judged on the forecast instead.
  const vf = villageFacts(place.village);
  if (vf?.flatPct != null && (report?.waterlogging || ctx.question === 'sow')) {
    numbers.push({ label: `Flat land in ${place.village} (water stands longer)`, value: vf.flatPct, unit: '%', source: 'Copernicus GLO-30 DEM, slope under 0.5°' });
  }
  if (ctx.question === 'frost') {
    const fr = cache('frost-amreli.json');
    if (fr) numbers.push({ label: 'Past winters with a night at or below 4 °C', value: fr.last30.wintersWithA4CNight, unit: `of ${fr.last30.winters}`, source: `${fr.source}; ${fr.note}` });
  }

  const onset = rules.rainfed ? usualOnset(ctx.farmer.district ?? 'Amreli', Number(date.slice(0, 4))) : null;
  if (onset) {
    numbers.push({ label: 'Usual monsoon start here', value: Number(onset.slice(8)), unit: MONTHS[Number(onset.slice(5, 7)) - 1],
      source: `${SRC_IMD}: median onset (20 mm in 3 days) over the 30 monsoons before ${date.slice(0, 4)}` });
  }

  const soilReady = rules.rainfed ? rain14 >= (rules.minCumulativeRainMm ?? 0) || soilPct >= 60 : soilPct >= 60;
  const verdict = rainChance3 != null && rainChance3 >= 50 ? 'rain_coming'
    : rules.rainfed && decisionRiskPct != null && decisionRiskPct >= 50 ? 'dry_spell_likely'
    : rules.rainfed ? 'stable' : 'dry_and_stable';
  const soilLine = soilPct >= 60 ? `Soil holds water (${soilPct}% full, ${Math.round(rain14)} mm in 14 days).`
    : rules.rainfed ? `Soil is still dry (${soilPct}% full, only ${Math.round(rain14)} mm in 14 days).`
    : `Topsoil is dry (${soilPct}% full), normal for this season; sowing needs irrigation.`;
  const line = [
    soilLine,
    rules.rainfed && dryRiskPct != null ? `${dryRiskPct}% of ${basis} show a 10-day dry spell (${dryRisk14Pct}% a 14-day one)${mode === 'replay' ? '; history, not a forecast for this day' : ''}.` : '',
    rules.rainfed && decisionBasis === 'forecast_that_day' ? `${decisionRiskPct >= 100 ? 'Both' : decisionRiskPct > 0 ? 'One' : 'Neither'} of the 2 forecasts made that day showed a fully dry week.` : '',
    forecastThen ? `Forecasts made that day expected ${Object.entries(forecastThen).map(([m, f]) => `${f.weekMm} mm (${MODEL_NAME[m] ?? m})`).join(' and ')} over the next week.`
      : rainChance3 != null ? `Rain chance in 3 days: ${rainChance3}% (${basis}).` : '',
  ].filter(Boolean).join(' ');

  return { name: 'Physics', verdict, line, numbers, soilPct, soilReady, rain14: Math.round(rain14), dryRiskPct, dryRisk14Pct,
    decisionRiskPct, decisionBasis, usualOnset: onset, rainChance3, rainChance5, forecastThen, outlook, members, awcMm: awc };
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
