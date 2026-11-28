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
  if (index === sowIndex(tm)) return { falseStart: true, text: 'MEGHNAAD would have said: WAIT' };
  return { falseStart: false, text: day.advice ? `MEGHNAAD that day: ${adviceWords(day.advice)}` : '' };
}

/** x by date (so gaps in the data keep their true spacing), bars by rain, the line by soil moisture 0–1. */
export function chartScales(tm, { width, height }) {
  const days = tm?.days ?? [];
  const died = seedDiedDate(tm);
  const start = toTime(days[0]?.date ?? '1970-01-01');
  const lastDay = days[days.length - 1]?.date ?? '1970-01-02';
  const end = Math.max(toTime(lastDay), died ? toTime(died) : 0, start + 86400000);
  const maxRain = Math.max(0, ...days.map((d) => Number(d.rainMm) || 0));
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
