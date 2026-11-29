import { describe, it, expect } from 'vitest';
import { yearSeries, rainShares, gaugeSatSeries, ranked, histogram, median, neighbours, reportKinds, findDistrict } from './dataDesk.js';

const amreli = {
  district: 'Amreli', jjasNormalMm: 691, jjasByYear: { 2016: 606, 2015: 709 },
  monthlyNormalMm: [0, 0, 1, 2, 4, 150, 247, 154, 140, 33, 4, 1],
  satelliteVsGauges: { years: { 2015: { imdMm: 709, imergMm: 820 } } },
  temperature: { cell: [21.5, 71.5] }, severePct30y: 34,
};
const others = [
  { district: 'Bhavnagar', jjasNormalMm: 600, jjasByYear: { 2015: 500 }, temperature: { cell: [21.5, 72] }, severePct30y: 40 },
  { district: 'Pune', jjasNormalMm: 700, jjasByYear: { 2015: 650 }, temperature: { cell: [18.5, 74] }, severePct30y: 5 },
];
const layer = { get: (d) => d.severePct30y };

describe('data desk helpers', () => {
  it('orders the monsoon years', () => {
    expect(yearSeries(amreli).map((d) => d.year)).toEqual([2015, 2016]);
  });
  it('splits a normal year into the four monsoon months and the rest, adding to 100%', () => {
    const s = rainShares(amreli);
    expect(s.parts.map((p) => p.label)).toEqual(['Jun', 'Jul', 'Aug', 'Sep', 'Other 8 months']);
    expect(s.parts.reduce((a, p) => a + p.pct, 0)).toBeCloseTo(100);
    expect(s.total).toBe(736);
  });
  it('reads gauges and satellite per year', () => {
    expect(gaugeSatSeries(amreli)).toEqual([{ year: 2015, imd: 709, imerg: 820 }]);
  });
  it('ranks districts and keeps the chosen one in view', () => {
    const r = ranked([amreli, ...others], layer, 2015, 'Pune', 1);
    expect(r.rows.map((x) => x.name)).toEqual(['Bhavnagar', 'Pune']);
    expect(r.mine.rank).toBe(3);
  });
  it('bins values and finds the median', () => {
    const h = histogram([1, 2, 3, 4], 2);
    expect(h.map((b) => b.count)).toEqual([2, 2]);
    expect(median([5, 1, 3])).toBe(3);
  });
  it('finds the nearest districts, the chosen one first', () => {
    expect(neighbours([amreli, ...others], amreli, 2).map((d) => d.district)).toEqual(['Amreli', 'Bhavnagar']);
  });
  it('counts reports the way the map flags them', () => {
    expect(reportKinds([{ trust: 0.2 }, { simulated: true, trust: 0.9 }, { trust: 0.8 }])).toEqual({ farmer: 1, simulated: 1, flagged: 1 });
  });
  it('matches district names loosely', () => {
    expect(findDistrict([amreli], 'AMRELI ')).toBe(amreli);
  });
});
