// Folk-vs-record scoreboard: how often each saying's prediction came true in Amreli,
// scored against measured data (ERA5 2010+, IMD gauge-grid monsoon totals). A saying is
// only scored in years when its sign actually appeared, and always against a base rate.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache, SERVER_DIR } from './data.js';
import { era5 } from '../agents/context.js';
import { nakshatra, holikaDahan, addDays, weekday } from './calendar.js';

const FOLK = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'folk.json'), 'utf8'));
const YEARS = Array.from({ length: 16 }, (_, i) => 2010 + i);       // ERA5 + IMD overlap

let memo;
export function scoreboard() {
  if (memo) return memo;
  const imd = cache('imd-amreli.json').years;
  const jjas = Object.fromEntries(imd.map((y) => [y.year, y.jjasMm]));
  const normal = median(imd.filter((y) => y.year >= 1996).map((y) => y.jjasMm));
  const goodYear = (y) => jjas[y] >= normal;

  const rows = FOLK.sayings.map((s) => {
    const base = { id: s.id, poet: s.poet, meaning: s.meaning, predicts: s.predicts };
    switch (s.test.type) {
      case 'holi_wind': {
        const cases = [];
        for (const y of YEARS) {
          const w = era5(holikaDahan(y))?.wdir;
          if (w == null) continue;
          const call = w >= 247.5 || w <= 22.5 ? 'wet' : w >= 45 && w <= 135 ? 'dry' : null;
          if (!call) continue;
          cases.push({ year: y, call, windDeg: w, jjasMm: jjas[y], hit: call === 'wet' ? goodYear(y) : !goodYear(y) });
        }
        return score(base, cases, 50, `Monsoon (Jun-Sep) rain at or above the 1996-2025 median of ${Math.round(normal)} mm`);
      }
      case 'friday_saturday_clouds': {
        let all = 0, allRain = 0;
        const cases = [];
        for (let d = '2010-01-02'; d <= '2026-11-14'; d = addDays(d, 1)) {
          if (weekday(d) !== 6) continue;
          const fri = era5(addDays(d, -1)), sat = era5(d);
          if (fri?.cloud == null || sat?.cloud == null) continue;
          const next = [1, 2, 3].map((k) => era5(addDays(d, k))?.rain ?? 0);
          const rained = next.some((v) => v >= 2.5);
          all++; if (rained) allRain++;
          if (fri.cloud >= s.test.minCloudPct && sat.cloud >= s.test.minCloudPct) cases.push({ date: d, hit: rained });
        }
        return score(base, cases, Math.round((100 * allRain) / all), 'At least 2.5 mm of rain in the 3 days after the Saturday', true);
      }
      case 'nakshatra_pattern': {
        if (!['good_season'].includes(s.predicts)) return { ...base, status: 'not_testable', note: 'Needs crop-yield records, not just rainfall.' };
        const cases = [];
        for (const y of YEARS) {
          if (signAppeared(s.test, y)) cases.push({ year: y, jjasMm: jjas[y], hit: goodYear(y) });
        }
        return score(base, cases, 50, `Monsoon (Jun-Sep) rain at or above the 1996-2025 median of ${Math.round(normal)} mm (proxy for a good season)`);
      }
      default:
        return { ...base, status: 'not_testable' };
    }
  });
  // Honest caveats, computed from the data rather than assumed.
  for (const r of rows) {
    const calls = new Set((r.cases ?? []).map((c) => c.call).filter(Boolean));
    if (r.id === 'holi-wind' && calls.size === 1) r.note = `The wind was ${[...calls][0] === 'wet' ? 'north-westerly' : 'easterly'} on every Holi tested, so the saying could not tell good years from bad ones; its hit rate is just the share of good years.`;
    if (['magha', 'uttara'].includes(r.id)) r.note = 'Partly circular: the sign is rain in August/September, which itself counts toward the season total used to score it.';
    if (r.id === 'friday-clouds' && r.hitRatePct != null) r.note = `Rain followed ${(r.hitRatePct / r.baseRatePct).toFixed(1)}x as often as after an ordinary Saturday.`;
  }
  memo = { place: 'Amreli', years: `${YEARS[0]}-${YEARS.at(-1)}`, sources: ['ERA5 reanalysis via Open-Meteo', 'IMD 0.25° gridded rainfall'], rows };
  return memo;
}

function signAppeared(t, year) {
  const rain = (name) => {
    const p = nakshatra(name, year);
    let sum = 0;
    for (let d = p.start; d <= p.end; d = addDays(d, 1)) sum += era5(d)?.rain ?? 0;
    return sum;
  };
  return (t.wet ?? []).every((n) => rain(n) >= t.wetMm)
    && (t.dry ?? []).every((n) => rain(n) < t.dryMm)
    && (t.some ?? []).every((n) => rain(n) >= t.someMm);
}

function score(base, cases, baseRatePct, outcome, keepFew = false) {
  const hits = cases.filter((c) => c.hit).length;
  return {
    ...base, status: cases.length ? 'scored' : 'sign_never_appeared', outcome,
    timesSignAppeared: cases.length, timesRight: hits,
    hitRatePct: cases.length ? Math.round((100 * hits) / cases.length) : null, baseRatePct,
    cases: keepFew ? cases.slice(-12) : cases,
  };
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
