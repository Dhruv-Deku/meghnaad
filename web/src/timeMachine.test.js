import { describe, it, expect } from 'vitest';
import tm from './mock/timemachine.json';
import { sowIndex, seedDiedDate, addDays, dayVerdict, chartScales, summaryText, adviceWords } from './timeMachine.js';

describe('time machine helpers', () => {
  it('finds the sowing day', () => {
    expect(tm.days[sowIndex(tm)].date).toBe('2015-06-26');
  });

  it('falls back to the first day after the sowing date when it is missing', () => {
    const sparse = { ...tm, days: tm.days.filter((d) => d.date !== '2015-06-26') };
    expect(sparse.days[sowIndex(sparse)].date).toBe('2015-06-27');
  });

  it('dates the seed dying at the end of the dry spell', () => {
    expect(addDays('2015-06-26', 26)).toBe('2015-07-22');
    expect(seedDiedDate(tm)).toBe('2015-07-22');
  });

  it('says WAIT on the false-start day, otherwise the day advice', () => {
    const i = sowIndex(tm);
    expect(dayVerdict(tm, i)).toEqual({ falseStart: true, text: 'MEGHNAAD would have said: WAIT' });
    expect(dayVerdict(tm, i - 2)).toEqual({ falseStart: false, text: 'MEGHNAAD that day: sow' });
    expect(dayVerdict(tm, 0)).toEqual({ falseStart: false, text: 'MEGHNAAD that day: too dry to sow' });
    expect(adviceWords('too_late')).toBe('too late to sow');
    expect(dayVerdict(tm, 99)).toEqual({ falseStart: false, text: '' });
  });

  it('scales dates across the chart width and rain to its height', () => {
    const s = chartScales(tm, { width: 600, height: 200 });
    expect(s.x(tm.days[0].date)).toBe(0);
    expect(s.x(tm.days[tm.days.length - 1].date)).toBe(600);
    expect(s.yRain(0)).toBe(200);
    expect(s.yRain(s.rainMax)).toBe(0);
    expect(s.rainMax).toBeGreaterThanOrEqual(123);
    expect(s.ySoil(1)).toBe(0);
    expect(s.ySoil(0)).toBe(200);
  });

  it('summarises the story in one sentence for screen readers', () => {
    expect(summaryText(tm)).toBe(
      'Amreli, June 2015: 123 mm fell on the wettest day. Farmers sowed on 26 June, then 27 dry days followed.',
    );
  });

  it('tolerates empty data', () => {
    expect(sowIndex({ days: [] })).toBe(-1);
    expect(summaryText(null)).toBe('');
  });
});
