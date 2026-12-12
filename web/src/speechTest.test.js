import { describe, it, expect } from 'vitest';
import { SENTENCES, closeness, scoreOne, summarise, editDistance } from './speechTest.js';

describe('real-speech test', () => {
  it('has 25 Hindi and 25 Gujarati sentences', () => {
    expect(SENTENCES).toHaveLength(50);
    expect(SENTENCES.filter((s) => s.lang === 'hi-IN')).toHaveLength(25);
    expect(SENTENCES.filter((s) => s.lang === 'gu-IN')).toHaveLength(25);
  });
  it('measures how close a transcript is, ignoring punctuation', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(closeness('कल बारिश होगी क्या?', 'कल बारिश होगी क्या')).toBe(1);
    expect(closeness('कल बारिश होगी क्या?', '')).toBe(0);
    expect(closeness('कल बारिश होगी क्या?', 'कल बारिश होगी')).toBeLessThan(1);
  });
  it('passes a sentence only when speech is sorted like the printed words', () => {
    const s = SENTENCES[1];
    expect(scoreOne(s, 'कल बारिश होगी', 'forecast', 'forecast').ok).toBe(true);
    expect(scoreOne(s, 'कल बार', 'forecast', 'unknown').ok).toBe(false);
    expect(scoreOne(s, '', 'forecast', 'forecast').ok).toBe(false);
  });
  it('totals a run overall and per language', () => {
    const r = summarise([{ lang: 'hi-IN', ok: true, closeness: 1 }, { lang: 'hi-IN', ok: false, closeness: 0.5 }, { lang: 'gu-IN', ok: true, closeness: 0.9 }]);
    expect(r).toMatchObject({ n: 3, ok: 2, pct: 66.7 });
    expect(r.byLang['hi-IN']).toMatchObject({ n: 2, ok: 1, pct: 50, closeness: 0.75 });
  });
});
