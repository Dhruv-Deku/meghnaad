// Folk agent: tests real Ghagh / Bhadli sayings against measured weather. Only data from
// before the decision date is used, so a saying is judged exactly as a farmer could have.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR } from '../lib/data.js';
import { nakshatra, holikaDahan, addDays, weekday, dayMonth } from '../lib/calendar.js';

const FOLK = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'folk.json'), 'utf8'));
const SRC_ERA5 = 'ERA5 reanalysis via Open-Meteo';

const DIRECTION = { rain_soon: 'wet', wet_season: 'wet', dry_season: 'dry' };

function rainBetween(day, start, end) {
  let sum = 0, n = 0;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const w = day(d);
    if (w?.rain != null) { sum += w.rain; n++; }
  }
  return n ? { mm: Math.round(sum * 10) / 10, days: n } : null;
}

function testNakshatra(s, date, day) {
  const t = s.test, year = Number(date.slice(0, 4));
  const groups = [['wet', t.wetMm, (mm, lim) => mm >= lim], ['dry', t.dryMm, (mm, lim) => mm < lim], ['some', t.someMm, (mm, lim) => mm >= lim]];
  const numbers = [];
  for (const [kind, lim, ok] of groups) {
    for (const name of t[kind] ?? []) {
      const p = nakshatra(name, year);
      if (p.end >= date) return null;                           // period not over yet: can't judge
      const r = rainBetween(day, p.start, p.end);
      if (!r || r.days < 10) return null;
      numbers.push({ label: `Rain in ${name} (${dayMonth(p.start)} to ${dayMonth(p.end)})`, value: r.mm, unit: 'mm', source: SRC_ERA5 });
      if (!ok(r.mm, lim)) return { matched: false, numbers };
    }
  }
  return { matched: true, numbers, predicts: s.predicts };
}

function testFridayClouds(s, date, day) {
  // Most recent Friday-Saturday pair ending on or before the decision day, within 3 days.
  let sat = date;
  while (weekday(sat) !== 6) sat = addDays(sat, -1);
  if (addDays(sat, 3) < date) return null;
  const fri = day(addDays(sat, -1)), sa = day(sat);
  if (fri?.cloud == null || sa?.cloud == null) return null;
  const numbers = [
    { label: `Cloud cover, Friday ${dayMonth(addDays(sat, -1))}`, value: fri.cloud, unit: '%', source: SRC_ERA5 },
    { label: `Cloud cover, Saturday ${dayMonth(sat)}`, value: sa.cloud, unit: '%', source: SRC_ERA5 },
  ];
  const matched = fri.cloud >= s.test.minCloudPct && sa.cloud >= s.test.minCloudPct;
  return { matched, numbers, predicts: s.predicts };
}

function testHoliWind(s, date, day) {
  const hd = holikaDahan(Number(date.slice(0, 4)));
  if (!hd || hd >= date) return null;
  const w = day(hd);
  if (w?.wdir == null) return null;
  const dir = w.wdir;
  const fromNorthWest = dir >= 247.5 || dir <= 22.5;           // W, NW or N
  const fromEast = dir >= 45 && dir <= 135;
  const numbers = [{ label: `Wind direction on Holika Dahan (${hd})`, value: dir, unit: '°', source: `${SRC_ERA5} (daily dominant direction)` }];
  if (fromNorthWest) return { matched: true, numbers, predicts: 'wet_season' };
  if (fromEast) return { matched: true, numbers, predicts: 'dry_season' };
  return { matched: false, numbers };
}

const TESTS = { nakshatra_pattern: testNakshatra, friday_saturday_clouds: testFridayClouds, holi_wind: testHoliWind };

export function folkAgent(ctx) {
  const results = [];
  const season = ctx.rules.season;
  for (const s of FOLK.sayings) {
    if (s.season !== 'any' && s.season !== season) continue;      // a monsoon sign says nothing about cumin
    const r = TESTS[s.test.type]?.(s, ctx.date, ctx.day);
    if (r) results.push({ saying: s, ...r });
  }
  const matched = results.filter((r) => r.matched);
  // Short-range signs beat seasonal ones; among seasonal ones prefer the most recent test.
  const primary = matched.find((r) => r.predicts === 'rain_soon') ?? matched.at(-1) ?? null;
  const src = (s) => FOLK.sources[s.source];

  if (!primary) {
    return { name: 'Folk', verdict: 'no_match', line: `Checked ${results.length} saying${results.length === 1 ? '' : 's'} against this season's weather; none of their signs appeared.`,
      numbers: results.flatMap((r) => r.numbers).slice(0, 3), direction: null, saying: null, tested: results.length };
  }
  const s = primary.saying;
  const verdict = `predicts_${primary.predicts}`;
  const what = { rain_soon: 'rain within days', wet_season: 'a good monsoon', dry_season: 'a dry year', good_season: 'a good harvest', crop_loss: 'crop damage', good_rabi: 'a good rabi crop' }[primary.predicts];
  return {
    name: 'Folk', verdict,
    line: `${s.poet}: "${s.meaning}" The sign appeared this year, so the saying predicts ${what}.`,
    numbers: primary.numbers.map((n) => ({ ...n, source: `${n.source}; saying from ${src(s).title}` })),
    direction: DIRECTION[primary.predicts] ?? null,
    saying: { id: s.id, poet: s.poet, text: s.text, roman: s.roman, meaning: s.meaning, source: src(s) },
    tested: results.length,
  };
}
