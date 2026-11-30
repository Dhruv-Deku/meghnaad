// How well each part of MEGHNAAD works, measured, for an "Is it accurate?" screen and the deck.
// Every number comes from a script you can re-run: benchmark-stt.py, check-satellite.py, backtest.py, backtest-soil.py.
import { cache } from './data.js';
import { SEEDS, climateFor, suitability } from './seeds.js';

// The 15 crops India's Arthapedia names as kharif or rabi, in 20 farm districts across the country: does the
// EcoCrop temperature model rate their official sowing months (June-July; October-November) suitable?
let seedMemo;
function seedCheck() {
  if (seedMemo) return seedMemo;
  const KHARIF = ['rice', 'maize', 'jowar', 'bajra', 'ragi', 'tur', 'soybean', 'groundnut', 'cotton'];
  const RABI = ['wheat', 'barley', 'oats', 'chana', 'alsi', 'mustard'];
  const D = ['Ludhiana', 'Karnal', 'Meerut', 'Varanasi', 'Patna', 'Indore', 'Jaipur', 'Amreli', 'Nashik', 'Guntur', 'Raichur', 'Thanjavur',
    'Cuttack', 'Akola', 'Bikaner', 'Hisar', 'Kota', 'Sangli', 'Belagavi', 'Nadia'];
  let ok = 0, all = 0, offFlagged = 0;
  const misses = [];
  for (const key of [...KHARIF, ...RABI]) for (const d of D) {
    const clim = climateFor({ district: d });
    if (clim?.district !== d) continue;
    const s = suitability(key, clim);
    const kharif = KHARIF.includes(key);
    all += 1;
    if (Math.max(...(kharif ? [5, 6] : [9, 10]).map((m) => s.irrigated[m])) >= 0.4) ok += 1;
    else misses.push(`${key} in ${d}`);
    if (s.irrigated[kharif ? 11 : 4] < 0.4) offFlagged += 1;   // kharif sown in December, rabi in May
  }
  seedMemo = {
    source: 'FAO ECOCROP crop needs + IMD district normals 1991-2020; seasons from Arthapedia (Indian Economic Service)',
    crops: Object.keys(SEEDS).length,
    officialMonthSuitablePct: Math.round((ok / all) * 1000) / 10, pairs: all, misses,
    wrongSeasonFlaggedPct: Math.round((offFlagged / all) * 1000) / 10,
    note: 'Temperature alone often allows the wrong season in warm districts, so answers also say a crop\'s official kharif or rabi season. Seed rate, spacing and varieties are not in the pack: the phone gives general guidance on them (LLM farm advisor), to confirm with the KVK.',
  };
  return seedMemo;
}

export function accuracy() {
  const stt = cache('stt-benchmark.json');
  const sat = cache('satellite-check.json');
  const bt = cache('backtest.json');
  const soil = cache('backtest-soil.json');
  return {
    crops: seedCheck(),
    speech: stt && {
      source: stt.source, model: stt.model, date: stt.date, audioMinutes: stt.audioMinutes,
      note: 'Clean read-aloud sentences; a noisy phone call from a field will do worse.',
      languages: Object.fromEntries(Object.entries(stt.languages).map(([k, v]) => [k, { clips: v.clips, wordErrorPct: v.werPct, charErrorPct: v.cerPct }])),
    },
    satellite: sat && {
      source: sat.source, period: sat.period, days: sat.days,
      rainDaysCaughtPct: sat.rainDays.satelliteSawPct,
      bigRainDaysCaughtPct: sat.bigRainDays.satelliteOver25mmPct,
      falseBigRainPct: sat.bigRainDays.satelliteOver25mmOnDryGaugeDayPct,
      satelliteToGaugeRatio: sat.bigRainDays.medianSatelliteToGaugeRatio,
    },
    forecasts: bt && {
      source: bt.source, places: bt.places, years: bt.years,
      ecmwf: bt.forecastSkill.ecmwf_ifs025, gfs: bt.forecastSkill.gfs_seamless,
    },
    // The headline: 30 years of gauge data, rule chosen on 1995-2014 and scored on 2015-2025.
    sowingAdvice: soil && {
      source: soil.source, places: soil.places, trainYears: soil.trainYears, testYears: soil.testYears,
      definitions: soil.definitions, chosenRule: soil.chosenRule,
      firstRain: soil.test['0'], soilRule: soil.test['50'], meghnaad: soil.test[soil.chosenRule],
      oldReplayRule: soil.test['50 + history_static (app as built)'],
    },
    // 2024-25 only (archived forecasts start in 2024): forecast-based waiting added no measurable gain.
    forecastWaiting: bt && {
      places: bt.places, years: bt.years, definitions: bt.definitions, chosenOn2024: bt.chosenRule,
      byRule: bt.farmerFollowsAdvice,
    },
  };
}
