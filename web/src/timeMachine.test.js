import { describe, it, expect } from 'vitest';
import tm from './mock/timemachine.json';
import { sowIndex, seedDiedDate, addDays, dayVerdict, chartScales, summaryText } from './timeMachine.js';

describe('time machine helpers', () => {
  it('finds the sowing day', () => {
    expect(sowIndex(tm)).toBe(3); // 2015-06-25
  });

  it('falls back to the first day after the sowing date when it is missing', () => {
    const sparse = { ...tm, days: tm.days.filter((d) => d.date !== '2015-06-25') };
    expect(sparse.days[sowIndex(sparse)].date).toBe('2015-06-26');
  });

  it('dates the seed dying at the end of the dry spell', () => {
    expect(addDays('2015-06-25', 27)).toBe('2015-07-22');
    expect(seedDiedDate(tm)).toBe('2015-07-22');
  });

  it('says WAIT on the false-start day, otherwise the day advice', () => {
    expect(dayVerdict(tm, 3)).toEqual({ falseStart: true, text: 'MEGHNAAD would have said: WAIT' });
    expect(dayVerdict(tm, 2)).toEqual({ falseStart: false, text: 'MEGHNAAD that day: sow?' });
    expect(dayVerdict(tm, 99)).toEqual({ falseStart: false, text: '' });
  });

  it('scales dates across the chart width and rain to its height', () => {
    const s = chartScales(tm, { width: 600, height: 200 });
    expect(s.x('2015-06-22')).toBe(0);
    expect(s.x('2015-07-22')).toBe(600);
    expect(s.yRain(0)).toBe(200);
    expect(s.yRain(s.rainMax)).toBe(0);
    expect(s.rainMax).toBeGreaterThanOrEqual(123);
    expect(s.ySoil(1)).toBe(0);
    expect(s.ySoil(0)).toBe(200);
  });

  it('summarises the story in one sentence for screen readers', () => {
    expect(summaryText(tm)).toBe(
      'Amreli, June 2015: 123 mm fell on the wettest day. Farmers sowed on 25 June, then 27 dry days followed.',
    );
  });

  it('tolerates empty data', () => {
    expect(sowIndex({ days: [] })).toBe(-1);
    expect(summaryText(null)).toBe('');
  });
});
