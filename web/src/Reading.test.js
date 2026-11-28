import { describe, it, expect } from 'vitest';
import { splitReading, unitGap } from './Reading.jsx';

describe('splitReading', () => {
  it('splits a figure from its unit', () => {
    expect(splitReading('18 mm')).toEqual(['18', 'mm']);
    expect(splitReading('193.6 mm')).toEqual(['193.6', 'mm']);
    expect(splitReading('70%')).toEqual(['70', '%']);
  });
  it('keeps words without a leading number whole', () => {
    expect(splitReading('Wait 4 days')).toEqual(['Wait 4 days', '']);
    expect(splitReading(null)).toEqual(['', '']);
  });
});

describe('unitGap', () => {
  it('spaces words but not % or °C', () => {
    expect(unitGap('mm')).toBe(' ');
    expect(unitGap('%')).toBe('');
    expect(unitGap('°C')).toBe('');
  });
});
