// Pure helpers for the Data desk's Crops view (CropDesk.jsx); the numbers come from GET /api/crops.

export const CROP_GROUPS = [
  { id: 'field', label: 'Field crops' },
  { id: 'veg', label: 'Vegetables' },
  { id: 'fruit', label: 'Fruit trees' },
  { id: 'other', label: 'Millets, herbs, fodder' },
];

/** Sowing fit 0-1 as a word the legend uses: best from 0.8, suitable from 0.4. */
export const fitLevel = (s) => (s >= 0.8 ? 'good' : s >= 0.4 ? 'fair' : 'poor');

/** True when month `m` (0-11) is a sowing month of the crop's official season (kharif June-July, rabi Oct-Nov). */
export const inSowSeason = (crop, m, sowMonths) => Boolean(crop?.season && sowMonths?.[crop.season]?.includes(m));

/** True when month `m` is in MEGHNAAD's sourced local sowing window (groundnut, cumin, wheat in Amreli). */
export const inLocalWindow = (crop, m) => Boolean(crop?.localWindow?.months?.includes(m));

/**
 * The crops of a group that suit sowing in month `m` here: the temperature over the season fits (0.8+), and a
 * kharif or rabi crop only in its own sowing months. Field crops need a known season (official or local window),
 * as the phone's answers do: temperature alone would offer castor in December. `rainOnly`: rain can carry them.
 */
export function suitNow(crops = [], group, m, sowMonths) {
  const list = crops.filter((c) => c.group === group);
  // A kharif or rabi crop in its own sowing months needs only a suitable temperature (0.4+); others need 0.8+.
  const ok = list.filter((c) => (inLocalWindow(c, m)
    || (c.season ? inSowSeason(c, m, sowMonths) && c.irrigated?.[m] >= 0.4 : group !== 'field' && c.irrigated?.[m] >= 0.8)));
  return { total: list.length, ok, rainOnly: ok.filter((c) => c.rainfed?.[m] >= 0.8) };
}

/** "okra · bhindi": the English name, then the Hindi one when it differs. */
export const cropLabel = (c) => (c?.names?.hi && c.names.hi.toLowerCase() !== c.names.en.toLowerCase() ? `${c.names.en} · ${c.names.hi}` : c?.names?.en ?? '');

/** Rows for the calendar: annual crops first in the server's order; perennials (same every month) after. */
export const calendarRows = (crops = [], group) => {
  const list = crops.filter((c) => c.group === group);
  return [...list.filter((c) => c.lifespan !== 'perennial'), ...list.filter((c) => c.lifespan === 'perennial')];
};
