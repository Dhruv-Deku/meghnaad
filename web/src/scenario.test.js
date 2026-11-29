import { describe, it, expect } from 'vitest';
import config from './mock/config.json';
import { pickScenario, shortLabel, FALLBACK_SCENARIO } from './scenario.js';

describe('pickScenario', () => {
  it('opens on golden path A by default', () => {
    expect(pickScenario(config.scenarios, null).mode).toBe('live');                 // opens on today's real data
    expect(pickScenario(config.scenarios, 'monsoon-2015')).toMatchObject({ id: 'monsoon-2015', date: '2015-06-25', crop: 'groundnut' });
  });
  it('keeps a saved choice the server still offers', () => {
    expect(pickScenario(config.scenarios, 'premonsoon-2025').date).toBe('2025-05-22');
  });
  it('drops a saved choice the server no longer offers', () => {
    expect(pickScenario(config.scenarios, 'gone').mode).toBe('live');
  });
  it('falls back to golden path A without a server list', () => {
    expect(pickScenario(undefined, 'live')).toBe(FALLBACK_SCENARIO);
    expect(pickScenario([], null)).toBe(FALLBACK_SCENARIO);
  });
});

describe('shortLabel', () => {
  it('names replays by date and live by crop', () => {
    expect(shortLabel(FALLBACK_SCENARIO)).toBe('Replay 25 Jun 2015');
    expect(shortLabel({ mode: 'live', crop: 'jeera', date: '2026-11-28' })).toBe('Live today, jeera');
  });
});
