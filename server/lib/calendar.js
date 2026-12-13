// Calendar helpers for the folk sayings: approximate solar nakshatra periods (the Sun's
// sidereal transit, which Ghagh's rain couplets refer to) and Holika Dahan dates.
// Nakshatra entry dates shift by about a day between years; that's within the accuracy
// of the sayings themselves. Holika Dahan = the evening before Holi (Dhuleti).

const NAKSHATRA_START = [
  ['Rohini', '05-25'], ['Mrigashira', '06-08'], ['Ardra', '06-22'], ['Punarvasu', '07-06'],
  ['Pushya', '07-20'], ['Ashlesha', '08-03'], ['Magha', '08-17'], ['Purva Phalguni', '08-31'],
  ['Uttara Phalguni', '09-13'], ['Hasta', '09-27'], ['Chitra', '10-10'], ['Swati', '10-24'],
  ['Vishakha', '11-06'], ['Anuradha', '11-19'], ['Jyeshtha', '12-02'], ['Mula', '12-15'], ['_end', '12-28'],
];

/** { start, end } (inclusive) of a solar nakshatra in a given year. */
export function nakshatra(name, year) {
  const i = NAKSHATRA_START.findIndex(([n]) => n === name);
  if (i < 0 || i === NAKSHATRA_START.length - 1) throw new Error(`unknown nakshatra ${name}`);
  const start = `${year}-${NAKSHATRA_START[i][1]}`;
  const next = `${year}-${NAKSHATRA_START[i + 1][1]}`;
  return { start, end: addDays(next, -1) };
}

export function currentNakshatra(date) {
  const md = date.slice(5);
  const hit = [...NAKSHATRA_START].reverse().find(([n, s]) => n !== '_end' && md >= s);
  return hit ? hit[0] : null;
}

// Holi (Dhuleti) dates; Holika Dahan is the evening before.
const HOLI = {
  2010: '03-01', 2011: '03-20', 2012: '03-08', 2013: '03-27', 2014: '03-17', 2015: '03-06', 2016: '03-24',
  2017: '03-13', 2018: '03-02', 2019: '03-21', 2020: '03-10', 2021: '03-29', 2022: '03-18', 2023: '03-08',
  2024: '03-25', 2025: '03-14', 2026: '03-04',
};
export function holikaDahan(year) {
  return HOLI[year] ? addDays(`${year}-${HOLI[year]}`, -1) : null;
}

export function addDays(d, n) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
}
export function weekday(d) {
  return new Date(`${d}T00:00:00Z`).getUTCDay();        // 0 Sunday ... 5 Friday, 6 Saturday
}
/** "2026-12-11" -> "11 Dec": day first, as Indian readers read dates (a bare "12-11" reads as 12 November). */
export function dayMonth(d) {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
}
