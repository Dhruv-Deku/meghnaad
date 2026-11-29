// Crop knowledge for ~120 Indian crops: what climate each needs (FAO ECOCROP) and, for the farmer's district,
// which months suit sowing (the EcoCrop model on IMD 1991-2020 district normals). Seed rate, spacing and
// varieties are not here: they differ by state and variety, so those questions still go to the Kisan Call Centre.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cache, SERVER_DIR } from './data.js';

const DOC = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'seeds.json'), 'utf8'));
export const SEEDS = DOC.crops;
export const SEEDS_SOURCE = DOC.source;
export const SEEDS_MODEL = DOC.model;

// ---------- finding a crop in what the farmer said ----------
const LETTER = '[\\p{L}\\p{M}]';
// Gujarati joins its endings to the word ("કપાસની વાવણી", "ભીંડામાં"), so a name may carry one; "મગફળી" is not "મગ".
const GU_ENDING = '(?:ની|નો|નું|ના|નાં|ને|માં|મા|થી|નુ)?';
const MATCHERS = Object.entries(SEEDS).map(([key, c]) => ({
  key,
  roman: new RegExp(`\\b(?:${c.roman})\\b`, 'g'),
  native: c.native.length ? new RegExp(`(?<!${LETTER})(?:${c.native.join('|')})(?=${GU_ENDING}(?!${LETTER}))`, 'gu') : null,
}));
/** The crop named in the sentence (the longest name wins: "kali mirch" is pepper, not chilli), or null. */
export function seedIn(t, raw = t) {
  let best = null;
  for (const m of MATCHERS) {
    for (const [re, s] of [[m.roman, t], [m.native, raw]]) {
      if (!re) continue;
      for (const x of s.matchAll(re)) if (!best || x[0].length > best.len) best = { key: m.key, len: x[0].length };
    }
  }
  return best?.key ?? null;
}

// ---------- the farmer's district climate ----------
const flat = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '');
let climates;
function loadClimates() {
  if (climates) return climates;
  const rain = cache('imd-district-normals.json')?.districts ?? {};
  const temp = cache('imd-district-temperature.json')?.districts ?? {};
  const cents = cache('district-centroids.json')?.districts ?? {};
  climates = Object.keys(rain).filter((d) => temp[d]?.tmaxNormalC && rain[d]?.monthlyNormalMm).map((d) => ({
    district: d, key: flat(d), centroid: cents[d] ?? temp[d].cell,
    rainMm: rain[d].monthlyNormalMm, tmax: temp[d].tmaxNormalC, tmin: temp[d].tminNormalC,
  }));
  return climates;
}
/** Monthly climate normals for a place: its district by name, else the district whose centre is nearest. */
export function climateFor(place) {
  const all = loadClimates();
  const byName = place?.district && all.find((c) => c.key === flat(place.district));
  if (byName) return byName;
  if (place?.lat == null || place?.lon == null) return null;
  let best = null, bestD = Infinity;
  for (const c of all) {
    const dLat = c.centroid[0] - place.lat, dLon = (c.centroid[1] - place.lon) * Math.cos((place.lat * Math.PI) / 180);
    const d = dLat * dLat + dLon * dLon;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

// ---------- the EcoCrop model (Hijmans et al. 2001; R dismo::ecocrop) ----------
// Score 0-1 on a trapezoid: 0 outside [lo, hi], rising to 1 across [optLo, optHi].
const trap = (v, lo, optLo, optHi, hi) => (v <= lo || v >= hi ? 0 : v < optLo ? (v - lo) / (optLo - lo) : v <= optHi ? 1 : (hi - v) / (hi - optHi));
const r2 = (x) => Math.round(x * 100) / 100;
/**
 * Months from sowing to harvest. ECOCROP's cycle range spans every variety worldwide (wheat 90-250 days); the
 * model uses the lower quarter of it, since Indian varieties sit near the short end (wheat ~4 months, not 6).
 */
export function seasonMonths(c) {
  if (c.lifespan === 'perennial' || !c.cycleDays) return 12;
  const [lo, hi] = c.cycleDays;
  return Math.min(12, Math.max(1, Math.round((lo + (hi - lo) / 4) / 30)));
}
/**
 * For each sowing month (0 = January): how well the district's normal climate suits the crop over its season.
 * `irrigated` scores temperature and frost only; `rainfed` also needs the season's normal rain in range.
 * `why[m]` names what limits each month: the coldest/hottest month, frost, or too little / too much rain.
 */
export function suitability(key, clim) {
  const c = SEEDS[key];
  if (!c || !clim) return null;
  const n = seasonMonths(c);
  const [tLo, tHi] = c.tempAbsC, [oLo, oHi] = c.tempOptC;
  const tavg = clim.tmax.map((x, i) => (x + clim.tmin[i]) / 2);
  const monthScore = tavg.map((t, i) => {
    const frost = c.killTempC != null && clim.tmin[i] < c.killTempC + 4;
    return { score: frost ? 0 : trap(t, tLo, oLo, oHi, tHi), t: Math.round(t * 10) / 10, tmin: clim.tmin[i], frost };
  });
  const irrigated = [], rainfed = [], why = [];
  for (let m = 0; m < 12; m++) {
    const months = Array.from({ length: n }, (_, k) => (m + k) % 12);
    const worst = months.reduce((a, i) => (monthScore[i].score < monthScore[a].score ? i : a), months[0]);
    const tScore = monthScore[worst].score;
    const rain = Math.round(months.reduce((a, i) => a + clim.rainMm[i], 0));
    const [rLo, rOpLo, rOpHi, rHi] = [c.rainAbsMm[0], c.rainOptMm[0], c.rainOptMm[1], c.rainAbsMm[1]];
    const rScore = rLo == null ? tScore : trap(rain, rLo, rOpLo, rOpHi, rHi);
    irrigated.push(r2(tScore));
    rainfed.push(r2(Math.min(tScore, rScore)));
    const w = monthScore[worst];
    why.push({
      temp: tScore >= 1 ? null : { month: worst, tavg: w.t, tmin: w.tmin, kind: w.frost ? 'frost' : w.t < oLo ? 'cold' : 'heat' },
      rain: rScore >= 1 ? null : { mm: rain, kind: rain < rOpLo ? 'dry' : 'wet' },
    });
  }
  return { months: n, irrigated, rainfed, why };
}

/** Runs of months scoring at least `min`, as [first, last] pairs (wrapping past December). */
export function windows(scores, min = 0.5) {
  const ok = scores.map((s) => s >= min);
  if (ok.every(Boolean)) return [[0, 11]];
  const start = ok.findIndex((x) => !x);
  const runs = [];
  for (let k = 1; k <= 12; k++) {
    const m = (start + k) % 12;
    if (ok[m] && !ok[(m + 11) % 12]) runs.push([m, m]);
    else if (ok[m]) runs[runs.length - 1][1] = m;
  }
  return runs;
}
/** The best sowing month (highest score; the start of the best run on a tie), or null if none scores above 0. */
export function bestMonth(scores) {
  const top = Math.max(...scores);
  if (top <= 0) return null;
  for (let m = 0; m < 12; m++) if (scores[m] === top && scores[(m + 11) % 12] !== top) return m;
  return scores.indexOf(top);
}
