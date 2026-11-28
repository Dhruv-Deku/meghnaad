// Time Machine: replays a REAL false start from IMD gridded rainfall (Amreli cell).
// Picks the severe false start (>= 15 dry days) with the longest dry spell in the last
// 15 years, runs a simple soil-water bucket over it, and marks what a correct forecast
// would have advised each day. This is a hindsight replay, labelled as such.
import { cache } from '../lib/data.js';

const BUCKET_MM = 100;      // plant-available water the root zone can hold
const ET_MM = 5;            // daily evapotranspiration in June, Saurashtra (typical)
const SOW_RAIN_MM = 20;     // a rain farmers sow on

let memo;
export function timeMachine() {
  if (memo !== undefined) return memo;
  const imd = cache('imd-amreli.json');
  if (!imd) return (memo = null);

  const latest = imd.years.at(-1).year;
  const candidates = imd.years.filter((y) => y.falseStart && y.dryDays >= 15 && y.year > latest - 15 && y.daily);
  const peak = (y) => Math.max(...y.daily.slice(0, daysBetween(`${y.year}-05-20`, y.dryFrom)));
  // Longest dry spell wins (the clearest story); a bigger sowing rain breaks ties.
  const best = candidates.sort((a, b) => b.dryDays - a.dryDays || peak(b) - peak(a))[0];
  if (!best) return (memo = null);

  const start = `${best.year}-05-20`;
  const dryIdx = daysBetween(start, best.dryFrom);
  // The farmer sows the day after the last big rain before the dry spell.
  let sowIdx = dryIdx - 1;
  while (sowIdx > 0 && best.daily[sowIdx] < SOW_RAIN_MM) sowIdx--;
  sowIdx += 1;

  let bucket = 0;
  const days = best.daily.map((rain, i) => {
    bucket = Math.min(BUCKET_MM, Math.max(0, bucket + rain - ET_MM));
    const next10 = best.daily.slice(i + 1, i + 11);
    const dryAhead = next10.length === 10 && next10.every((r) => r < 2.5);
    const advice = bucket < 30 ? 'too_dry' : dryAhead ? 'wait' : 'sow';
    return { date: addDays(start, i), rainMm: rain, soil: Math.round((bucket / BUCKET_MM) * 100) / 100, advice };
  });

  const sow = addDays(start, sowIdx);
  const storm = (cache('cyclones-amreli.json')?.storms ?? []).find((s) => Math.abs(daysBetween(s.closestTime.slice(0, 10), sow)) <= 3);

  return (memo = {
    place: 'Amreli', year: best.year, mode: 'hindsight',
    note: 'Observed IMD rainfall; advice shows what a correct 10-day forecast would have said.',
    source: imd.source,
    falseStart: { sowDate: addDays(start, sowIdx), sowRainMm: best.daily[sowIdx - 1], dryFrom: best.dryFrom, dryDays: best.dryDays },
    storm: storm ? { name: storm.name, closestKm: storm.closestKm, closest: storm.closestTime, nature: storm.nature, source: 'NOAA IBTrACS' } : null,
    days,
  });
}

function daysBetween(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function addDays(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }
