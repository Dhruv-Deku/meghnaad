import { describe, it, expect } from 'vitest';
import { reportRows, reportSummary } from './ReportCard.jsx';
import mock from './mock/report.json';
import missed from './mock/report-missed.json';

const farmer = { district: 'Amreli' };

describe('reportRows', () => {
  it('puts every parsed field into plain words', () => {
    expect(Object.fromEntries(reportRows(mock.report, farmer))).toEqual({
      Village: 'Chital, Amreli',
      Rain: '15 mm',
      'How long': '30 minutes',
      'How hard': 'Heavy (tez)',
      Soil: 'Wet to 20 cm (ek bitta)',
      'Standing water': 'No',
      Confidence: '82%',
    });
  });

  it('leaves missing fields empty instead of inventing them', () => {
    const rows = Object.fromEntries(reportRows(missed.report, farmer));
    expect(rows.Rain).toBe(null);
    expect(rows['How long']).toBe(null);
    expect(rows['How hard']).toBe('Heavy (tez)');
  });

  it('returns nothing without a report', () => {
    expect(reportRows(null, farmer)).toEqual([]);
  });
});

describe('reportSummary', () => {
  it('says the report in one line', () => {
    expect(reportSummary(mock.report, { village: 'Chital' })).toBe('Chital: 15 mm in 30 minutes, soil wet to 20 cm (ek bitta), 82% sure');
  });
  it('falls back to the rain strength when there is no amount yet', () => {
    expect(reportSummary(missed.report, { village: 'Chital' })).toBe('Chital: heavy (tez) rain, 40% sure');
  });
});
