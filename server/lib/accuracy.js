// How well each part of MEGHNAAD works, measured, for an "Is it accurate?" screen and the deck.
// Every number comes from a script you can re-run: benchmark-stt.py, check-satellite.py, backtest.py.
import { cache } from './data.js';

export function accuracy() {
  const stt = cache('stt-benchmark.json');
  const sat = cache('satellite-check.json');
  const bt = cache('backtest.json');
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
    sowingAdvice: bt && {
      places: bt.places, years: bt.years, definitions: bt.definitions, chosenRule: bt.chosenRule,
      byRule: bt.farmerFollowsAdvice,
    },
  };
}
