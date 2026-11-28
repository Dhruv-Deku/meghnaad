// Satellite agent: what NASA's satellites (and IMD's gauge grid) saw over the village,
// compared with what the farmer reported.
import { cache } from '../lib/data.js';
import { nasaPower } from '../lib/live.js';
import { addDays } from '../lib/calendar.js';
import { imergAt } from '../lib/imerg.js';

const SRC_IMERG = 'NASA GPM IMERG via NASA POWER';
const SRC_MERRA = 'NASA MERRA-2 via NASA POWER';
const SRC_IMD = 'IMD 0.25° gridded rainfall (rain-gauge network)';

/** IMD gauge-grid rain for the cell nearest (lat, lon) on a date, if we have it. */
export function imdCell(lat, lon, date) {
  const a = cache('imd-amreli-area.json');
  const grid = a?.days?.[date];
  if (!grid) return null;
  const i = a.lats.reduce((b, v, k) => (Math.abs(v - lat) < Math.abs(a.lats[b] - lat) ? k : b), 0);
  const j = a.lons.reduce((b, v, k) => (Math.abs(v - lon) < Math.abs(a.lons[b] - lon) ? k : b), 0);
  return grid[i][j];
}

export async function satelliteAgent(ctx) {
  const { place, date, mode, report } = ctx;
  const nasa = await nasaPower(place.lat, place.lon, addDays(date, -8), date);
  const live = nasa.live ? 'live' : 'cached Amreli point';
  // NASA days are UTC, a farmer's day is IST: an evening storm can land on 'yesterday'.
  const two = [addDays(date, -1), date].map((d) => nasa.days.find((x) => x.date === d)).filter(Boolean);
  const pick = (k) => { const v = two.map((d) => d[k]).filter((x) => x != null); return v.length ? Math.max(...v) : null; };
  const day = two.length ? { imergMm: pick('imergMm'), merraMm: pick('merraMm') } : null;
  const lastWeekMerra = nasa.days.filter((d) => d.merraMm != null).slice(-7).reduce((a, d) => a + d.merraMm, 0);
  const imd = mode === 'replay' ? imdCell(place.lat, place.lon, date) : null;

  const numbers = [];
  let satMm = null;
  if (day?.imergMm != null) {
    satMm = day.imergMm;
    numbers.push({ label: 'Satellite rain (heaviest of last 2 days)', value: day.imergMm, unit: 'mm', source: `${SRC_IMERG} (${live})` });
  }
  if (day?.merraMm != null) {
    satMm ??= day.merraMm;
    numbers.push({ label: 'Reanalysis rain (heaviest of last 2 days)', value: day.merraMm, unit: 'mm', source: `${SRC_MERRA} (${live})` });
  }
  if (imd != null) numbers.push({ label: 'Rain gauges today', value: imd, unit: 'mm', source: SRC_IMD });
  const district = ctx.farmer.district ?? 'Amreli';
  const dIm = [addDays(date, -1), date].map((d) => imergAt(district, d)).filter((v) => v != null);
  if (dIm.length) numbers.push({ label: `Satellite rain, ${district} district average (heaviest of last 2 days)`, value: Math.max(...dIm), unit: 'mm', source: 'NASA GPM IMERG Final V07, district mean (GES DISC)' });
  numbers.push({ label: 'Rain, last 7 days', value: Math.round(lastWeekMerra * 10) / 10, unit: 'mm', source: `${SRC_MERRA} (${live})` });

  const farmerMm = report?.rainMm ?? null;
  let verdict, line;
  if (satMm == null && mode === 'live') {
    verdict = lastWeekMerra >= 10 ? 'rain_seen' : 'dry';
    line = lastWeekMerra >= 10 ? `Satellites saw about ${r0(lastWeekMerra)} mm over the last week; today's pass isn't processed yet.`
      : `Satellites saw no real rain over ${place.village} in the last week (${r0(lastWeekMerra)} mm).`;
  } else if (satMm == null) {
    verdict = 'no_data';
    line = `No satellite reading for ${date}.`;
  } else if (farmerMm == null) {
    verdict = satMm >= 10 ? 'rain_seen' : 'dry';
    line = satMm >= 10 ? `Satellites saw about ${r0(satMm)} mm over ${place.village}.` : `Satellites saw little or no rain over ${place.village} (${r0(satMm)} mm).`;
  } else {
    const ratio = Math.max(farmerMm, 1) / Math.max(satMm, 1);
    verdict = ratio > 2 ? 'sees_less' : ratio < 0.5 ? 'sees_more' : 'confirms';
    line = verdict === 'confirms'
      ? `Satellites saw about ${r0(satMm)} mm, which matches the farmer's ${r0(farmerMm)} mm.`
      : `Satellites saw about ${r0(satMm)} mm but the farmer reports ${r0(farmerMm)} mm. A 10 km satellite pixel can miss a village storm.`;
  }
  if (imd != null && satMm != null && Math.abs(imd - satMm) > Math.max(10, 0.5 * imd)) {
    line += ` Gauges measured ${r0(imd)} mm, so the satellite is off here too.`;
  }
  return { name: 'Satellite', verdict, line, numbers, satMm, imdMm: imd };
}

const r0 = (x) => Math.round(x);
