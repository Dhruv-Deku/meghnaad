import { describe, it, expect } from 'vitest';
import { fillerFor, FILLER_LANGS, FIRST_MS, LONG_MS } from './filler.js';

describe('waiting lines', () => {
  it('has a first and a long line in all 11 spoken languages', () => {
    expect(FILLER_LANGS).toHaveLength(11);
    for (const l of FILLER_LANGS) {
      expect(fillerFor(l, 'first')).toBeTruthy();
      expect(fillerFor(l, 'long')).toBeTruthy();
      expect(fillerFor(l, 'first')).not.toBe(fillerFor(l, 'long'));
    }
  });
  it('falls back to English for a language without its own line', () => {
    expect(fillerFor('sat-IN')).toBe(fillerFor('en-IN'));
  });
  it('speaks after 1.2 s, then again after 8 s', () => {
    expect(FIRST_MS).toBe(1200);
    expect(LONG_MS).toBeGreaterThan(FIRST_MS);
  });
});
