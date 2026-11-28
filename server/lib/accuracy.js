// How well each part of MEGHNAAD works, measured, for an "Is it accurate?" screen and the deck.
// Every number comes from a script you can re-run: benchmark-stt.py, check-satellite.py, backtest.py, backtest-soil.py.
import { cache } from './data.js';

export function accuracy() {
  const stt = cache('stt-benchmark.json');
  const sat = cache('satellite-check.json');
  const bt = cache('backtest.json');
  const soil = cache('backtest-soil.json');
  return {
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
