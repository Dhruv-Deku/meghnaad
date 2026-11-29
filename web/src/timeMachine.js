// Pure helpers for TimeMachine.jsx: the June 2015 Amreli false start from GET /api/timemachine.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const toTime = (iso) => Date.parse(`${iso}T00:00:00Z`);

export function addDays(iso, n) {
  return new Date(toTime(iso) + n * 86400000).toISOString().slice(0, 10);
}

/** "25 June 2015" (long) or "25 Jun" (short). */
export function formatDay(iso, short = false) {
  const d = new Date(toTime(iso));
  const m = MONTHS[d.getUTCMonth()];
  return short ? `${d.getUTCDate()} ${m.slice(0, 3)}` : `${d.getUTCDate()} ${m} ${d.getUTCFullYear()}`;
}

/** Index of the sowing day, or the first day after it when that date is missing. -1 when unknown. */
export function sowIndex(tm) {
  const days = tm?.days ?? [];
  const sow = tm?.falseStart?.sowDate;
  if (!days.length || !sow) return -1;
  const exact = days.findIndex((d) => d.date === sow);
  if (exact >= 0) return exact;
  return days.findIndex((d) => d.date > sow);
}

/** The last day of the dry spell: dryFrom (or the day after sowing) plus dryDays - 1. */
export function seedDiedDate(tm) {
  const fs = tm?.falseStart;
  if (!fs?.sowDate || fs.dryDays == null) return null;
  const from = fs.dryFrom ?? addDays(fs.sowDate, 1);
  return addDays(from, fs.dryDays - 1);
}

const ADVICE_WORDS = { too_dry: 'too dry to sow', sow: 'sow', wait: 'wait', too_late: 'too late to sow' };
/** The server's advice code in plain words: too_dry -> "too dry to sow". */
export const adviceWords = (code) => ADVICE_WORDS[code] ?? String(code ?? '').replace(/_/g, ' ');

export function dayVerdict(tm, index) {
  const day = tm?.days?.[index];
  if (!day) return { falseStart: false, text: '' };
  // GET /api/timemachine is hindsight: its advice is what a correct 10-day forecast would have said.
  if (index === sowIndex(tm)) return { falseStart: true, text: 'With a correct 10-day forecast, MEGHNAAD would have said: WAIT' };
  return { falseStart: false, text: day.advice ? `With a correct forecast that day: ${adviceWords(day.advice)}` : '' };
}

/** x by date (so gaps in the data keep their true spacing), bars by rain, the line by soil moisture 0–1. */
export function chartScales(tm, { width, height, extraMax = 0 }) {
  const days = tm?.days ?? [];
  const died = seedDiedDate(tm);
  const start = toTime(days[0]?.date ?? '1970-01-01');
  const lastDay = days[days.length - 1]?.date ?? '1970-01-02';
  const end = Math.max(toTime(lastDay), died ? toTime(died) : 0, start + 86400000);
  const maxRain = Math.max(0, extraMax, ...days.map((d) => Number(d.rainMm) || 0));
  const rainMax = Math.max(20, Math.ceil(maxRain / 20) * 20);
  return {
    x: (iso) => ((toTime(iso) - start) / (end - start)) * width,
    yRain: (mm) => height - (Math.max(0, Number(mm) || 0) / rainMax) * height,
    ySoil: (v) => height - Math.min(1, Math.max(0, Number(v) || 0)) * height,
    rainMax,
    dayWidth: (86400000 / (end - start)) * width,
  };
}

/** One sentence that tells the whole story, for the subtitle and screen readers. */
export function summaryText(tm) {
  if (!tm?.days?.length || !tm.falseStart) return '';
  const maxRain = Math.max(...tm.days.map((d) => Number(d.rainMm) || 0));
  const sow = new Date(toTime(tm.falseStart.sowDate));
  const month = MONTHS[sow.getUTCMonth()];
  return `${tm.place}, ${month} ${tm.year}: ${Math.round(maxRain)} mm fell on the wettest day. ` +
    `Farmers sowed on ${sow.getUTCDate()} ${month}, then ${tm.falseStart.dryDays} dry days followed.`;
}

// ---------- P4: satellite series, NDVI, the Physics agent's "wetter than" share, the storm ----------

/** /api/series → Map(date → { rainMm, sm }) for one season. */
export function seriesByDate(series) {
  const m = new Map();
  (series?.dates ?? []).forEach((d, i) => m.set(d, { rainMm: series.rainMm?.[i] ?? null, sm: series.soilMoisture?.[i] ?? null }));
  return m;
}

/** "Wetter than this share of the previous 15 years (same week)" from a /api/sabha answer → { pct, years }. */
export function wetterShare(sabha) {
  const physics = sabha?.agents?.find((a) => a.name === 'Physics');
  for (const n of physics?.numbers ?? []) {
    const m = /wetter than this share of the previous (\d+) years/i.exec(n.label ?? '');
    if (m && n.value != null) return { pct: Math.round(n.value), years: Number(m[1]) };
  }
  return null;
}

const dayOfYear = (iso) => Math.round((toTime(iso) - Date.parse(`${iso.slice(0, 4)}-01-01T00:00:00Z`)) / 86400000) + 1;

/**
 * NDVI (16-day composites) for one year's May-October against the average of every other year at the same
 * day of the year → { points: [{ date, value, avg }], julyPct } where julyPct is how much greener (+) or
 * browner (-) July was than usual.
 */
export function ndviCompare(ndvi, year) {
  const byDoy = new Map();
  const mine = [];
  for (const p of ndvi?.series ?? []) {
    if (p.ndvi == null) continue;
    const y = Number(p.date.slice(0, 4));
    const month = Number(p.date.slice(5, 7));
    if (month < 5 || month > 10) continue;
    if (y === year) mine.push(p);
    else {
      const k = dayOfYear(p.date);
      const a = byDoy.get(k) ?? [];
      a.push(p.ndvi);
      byDoy.set(k, a);
    }
  }
  const points = mine
    .map((p) => {
      const others = byDoy.get(dayOfYear(p.date));
      return { date: p.date, value: p.ndvi, avg: others?.length ? others.reduce((s, v) => s + v, 0) / others.length : null };
    })
    .filter((p) => p.avg != null);
  const july = points.filter((p) => p.date.slice(5, 7) === '07');
  const julyPct = july.length
    ? Math.round((july.reduce((s, p) => s + p.value / p.avg, 0) / july.length - 1) * 100)
    : null;
  return { points, julyPct };
}

/** "An unnamed storm passed 24 km from Chital on 23 June (NOAA IBTrACS)". */
export function stormLine(storm, place = 'Chital') {
  if (!storm?.closestKm) return '';
  const name = !storm.name || /unnamed/i.test(storm.name) ? 'An unnamed storm' : `Storm ${storm.name}`;
  const when = storm.closest ? ` on ${formatDay(storm.closest.slice(0, 10)).replace(/ \d{4}$/, '')}` : '';
  return `${name} passed ${storm.closestKm} km from ${place}${when}${storm.source ? ` (${storm.source})` : ''}`;
}

/** Total rain over the `days` days after `from` (the day itself not included). */
export function rainAfter(series, from, days) {
  const end = addDays(from, days);
  let mm = 0;
  (series?.dates ?? []).forEach((d, i) => { if (d > from && d <= end) mm += Number(series.rainMm?.[i]) || 0; });
  return Math.round(mm);
}
