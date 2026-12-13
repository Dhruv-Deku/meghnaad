import { describe, it, expect } from 'vitest';
import { reportRows, reportSummary, formatDuration, villageNumbers } from './ReportCard.jsx';
import mock from './mock/report.json';
import missed from './mock/report-missed.json';

const farmer = { district: 'Amreli' };

describe('reportRows', () => {
  it('puts every parsed field into plain words', () => {
    expect(Object.fromEntries(reportRows(mock.report, farmer))).toEqual({
      Village: 'Chital, Amreli',
      Rain: '120 mm',
      'How long': '2 hours',
      'How hard': 'Downpour (moosladhaar)',
      Soil: 'Wet to 20 cm (ek bitta)',
      'Standing water': 'Yes',
      'Reading confidence': '100%',
    });
  });

  it('leaves missing fields empty instead of inventing them', () => {
    const rows = Object.fromEntries(reportRows(missed.report, farmer));
    expect(rows['How long']).toBe(null);
    expect(rows.Soil).toBe(null);
    expect(rows['Standing water']).toBe(null);
    expect(rows['How hard']).toBe('Downpour (moosladhaar)');
  });

  it('returns nothing without a report', () => {
    expect(reportRows(null, farmer)).toEqual([]);
  });
});

describe('reportSummary', () => {
  it('says the report in one line', () => {
    expect(reportSummary(mock.report, { village: 'Chital' })).toBe('Chital: 120 mm in 2 hours, soil wet to 20 cm (ek bitta), standing water, read clearly');
    expect(formatDuration(30)).toBe('30 minutes');
    expect(formatDuration(90)).toBe('1 hour 30 minutes');
  });
  it('says the missed-call estimate, or the rain strength when there is no amount', () => {
    expect(reportSummary(missed.report, { village: 'Chital' })).toBe('Chital: 30 mm, a rough estimate');
    expect(reportSummary({ intensity: 'heavy', confidence: 0.4 }, { village: 'Chital' })).toBe('Chital: heavy (tez) rain, read in part');
  });
});

describe('villageNumbers', () => {
  it('turns villageFacts and lightning into sourced numbers', () => {
    const nums = villageNumbers(mock.report);
    expect(nums.map((n) => n.label)).toEqual(['Farmland', 'Height', 'Flat land (water stands longer)', 'Slope', 'Lightning (India median 11.2)']);
    expect(nums.find((n) => n.label === 'Farmland')).toMatchObject({ value: 94, unit: '%' });
    expect(nums.at(-1).source).toMatch(/TRMM LIS/);
    expect(nums.every((n) => n.source)).toBe(true);
  });
  it('is empty when the server sent neither', () => {
    expect(villageNumbers({ rainMm: 10 })).toEqual([]);
    expect(villageNumbers(null)).toEqual([]);
  });
});
