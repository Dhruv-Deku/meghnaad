import { describe, expect, it } from 'vitest';
import { fitLevel, inSowSeason, inLocalWindow, suitNow, cropLabel, calendarRows } from './cropDesk.js';

const sow = { kharif: [5, 6], rabi: [9, 10] };
const crop = (key, group, season, irr, rf = irr, lifespan = 'annual') => ({
  key, group, season, lifespan, names: { en: key, hi: key.toUpperCase() }, irrigated: Array(12).fill(irr), rainfed: Array(12).fill(rf),
});

describe('crop desk helpers', () => {
  it('grades a fit', () => {
    expect([fitLevel(0.9), fitLevel(0.5), fitLevel(0.1)]).toEqual(['good', 'fair', 'poor']);
  });

  it('knows the official sowing months', () => {
    expect(inSowSeason({ season: 'kharif' }, 6, sow)).toBe(true);
    expect(inSowSeason({ season: 'kharif' }, 10, sow)).toBe(false);
    expect(inSowSeason({ season: null }, 6, sow)).toBe(false);
  });

  it('lists what suits a month: warm enough, and kharif/rabi crops only in season', () => {
    const crops = [crop('cotton', 'field', 'kharif', 1, 1), crop('wheat', 'field', 'rabi', 1, 0), crop('okra', 'veg', null, 1, 0)];
    const nov = suitNow(crops, 'field', 10, sow);
    expect(nov.total).toBe(2);
    expect(nov.ok.map((c) => c.key)).toEqual(['wheat']);
    expect(nov.rainOnly).toEqual([]);
    expect(suitNow(crops, 'field', 6, sow).rainOnly.map((c) => c.key)).toEqual(['cotton']);
    expect(suitNow(crops, 'veg', 2, sow).ok.map((c) => c.key)).toEqual(['okra']);
    // A field crop with no known season is not offered on temperature alone; a sourced local window counts.
    const more = [crop('castor', 'field', null, 1), { ...crop('cumin', 'field', null, 0.2), localWindow: { months: [10, 11] } }];
    expect(suitNow(more, 'field', 10, sow).ok.map((c) => c.key)).toEqual(['cumin']);
    // Wheat in Ludhiana in November scores 0.7 (FAO's range is cool): in its rabi season that is enough.
    expect(suitNow([crop('wheat', 'field', 'rabi', 0.7)], 'field', 10, sow).ok).toHaveLength(1);
    expect(suitNow([crop('okra', 'veg', null, 0.7)], 'veg', 10, sow).ok).toHaveLength(0);
    expect(inLocalWindow(more[1], 11)).toBe(true);
  });

  it('labels and orders rows', () => {
    expect(cropLabel({ names: { en: 'okra', hi: 'bhindi' } })).toBe('okra · bhindi');
    expect(cropLabel({ names: { en: 'coffee', hi: 'coffee' } })).toBe('coffee');
    const rows = calendarRows([crop('mango', 'x', null, 1, 1, 'perennial'), crop('okra', 'x', null, 1)], 'x');
    expect(rows.map((c) => c.key)).toEqual(['okra', 'mango']);
  });
});
