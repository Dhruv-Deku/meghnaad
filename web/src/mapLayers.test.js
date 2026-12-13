import { describe, it, expect } from 'vitest';
import api from './mock/districts.json';
import { DISTRICT_LAYERS, layerById, joinDistricts, scaleFor, fillColorExpr, formatValue, normName, yearWithData } from './mapLayers.js';

const fc = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: null, properties: { district: 'AMRELI' } },
    { type: 'Feature', geometry: null, properties: { district: 'Nowhere' } },
  ],
};

describe('district layers', () => {
  it('has the nine layers the prompt asks for, each with a unit and a source', () => {
    expect(DISTRICT_LAYERS).toHaveLength(9);
    expect(DISTRICT_LAYERS.every((l) => l.unit && l.source && typeof l.get === 'function')).toBe(true);
  });

  it('joins boundaries to API records by name and leaves unmatched districts without a value', () => {
    const { fc: out, matched, values } = joinDistricts(fc, api.districts, layerById('severe'), 2015);
    expect(matched).toBe(1);
    expect(out.features[0].properties).toEqual({ district: 'AMRELI', v: 34 });
    expect(out.features[1].properties).toEqual({ district: 'Nowhere' });
    expect(values).toEqual([34]);
  });

  it('compares a monsoon to normal, using the latest year with data', () => {
    const amreli = api.districts[0];
    const { fc: out, yearUsed } = joinDistricts(fc, api.districts, layerById('monsoon'), 2015);
    expect(yearUsed).toBe(2015);
    expect(out.features[0].properties.v).toBe(Math.round((amreli.jjasByYear['2015'] / amreli.jjasNormalMm) * 100));
    expect(yearWithData(api.districts, 2026)).toBe(2025);
  });

  it('builds rising stops, and diverging stops centred on the layer centre', () => {
    const seq = scaleFor(layerById('lightning'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(seq.map(([v]) => v)).toEqual([...seq.map(([v]) => v)].sort((a, b) => a - b));
    const div = scaleFor(layerById('water'), [-6, -2, 0, 1, 2.3]);
    expect(div[2][0]).toBe(0);
    expect(div[0][0]).toBe(-div[4][0]);
    expect(fillColorExpr([])).toBe('rgba(0,0,0,0)');
    expect(fillColorExpr(div)[0]).toBe('case');
  });

  it('formats values with their unit', () => {
    expect(formatValue(layerById('severe'), 34)).toBe('34% of monsoons');
    expect(formatValue(layerById('water'), 2.26)).toBe('+2.3 cm/yr');
    expect(formatValue(layerById('lightning'), 3.7)).toBe('3.7 flashes/km²/yr');
    expect(formatValue(layerById('heat'), null)).toBe('No data');
    expect(formatValue(layerById('severe'), 0, { short: true })).toBe('0%');
    expect(formatValue(layerById('water'), 2.26, { short: true })).toBe('+2.3');
    expect(normName(' Amreli. ')).toBe('amreli');
  });
});
