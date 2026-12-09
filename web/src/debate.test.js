import { describe, expect, it } from 'vitest';
import { debateScript, reads, spokenLine, splitLine } from './debate.js';

const agents = [
  { name: 'Satellite', verdict: 'rain_seen', line: 'Satellites saw about 127 mm over Chital.' },
  { name: 'Physics', verdict: 'dry_spell_likely', line: 'Soil holds water (100% full, 106 mm in 14 days). 67% of 30 past monsoons show a 10-day dry spell (40% a 14-day one); history, not a forecast for this day.' },
  { name: 'Crowd', verdict: 'neighbours_only', line: '9 simulated neighbours (from IMD gauges) reported a median of 156 mm.' },
  { name: 'Folk', verdict: 'predicts_wet_season', line: 'Bhadli (Saurashtra): "If the wind comes from the north and the west on the day of Holi, the year will witness heavy monsoons." The sign appeared this year, so the saying predicts a good monsoon.' },
];

describe('the Sabha out loud', () => {
  it('says each agent short: no brackets, the folk saying by name, not quoted', () => {
    expect(spokenLine(agents[1])).toBe('Soil holds water. 67% of 30 past monsoons show a 10-day dry spell; history, not a forecast for this day.');
    expect(spokenLine(agents[2])).toBe('9 simulated neighbours reported a median of 156 mm.');
    expect(spokenLine(agents[3])).toBe('Bhadli has a saying for this. The sign appeared this year, so the saying predicts a good monsoon.');
    expect(spokenLine({ line: 'Satellites saw about 42 mm. Today is not in yet.' })).toBe('Satellites saw about 42 mm. Today is not in yet.');
    for (const a of agents) expect(spokenLine(a).length).toBeLessThanOrEqual(110);
  });

  it('splits on the rain, not on sow or wait, because what rain means depends on the crop', () => {
    expect(reads('rain_seen')).toBe('wet');
    expect(reads('dry_spell_likely')).toBe('dry');
    expect(reads('trusted')).toBeNull();
    expect(splitLine(agents, { drivenBy: 'Physics' })).toBe('The council is split on the rain. Satellite and Folk see rain; Physics sees dry days. I side with Physics.');
    // Jeera: everyone sees rain coming, and the Referee still says wait. No contradiction is spoken.
    const wetOnly = [{ name: 'Satellite', verdict: 'rain_seen' }, { name: 'Physics', verdict: 'rain_coming' }];
    expect(splitLine(wetOnly, { drivenBy: 'Physics' }, 'jeera')).toBe('Satellite and Physics see rain, and no one sees dry days. Physics decides what that means for jeera.');
    expect(splitLine([{ name: 'Crowd', verdict: 'trusted' }], { drivenBy: 'Crowd' })).toBe('Crowd carries the most weight today.');
  });

  it('runs agents in their own voices, then the split, then the advice in the farmer’s language', () => {
    const script = debateScript({ agents, scenario: { crop: 'groundnut' }, referee: { drivenBy: 'Physics' }, speech: { text: 'Ramesh bhai, ruk jaiye.', lang: 'hi-IN' } });
    expect(script.map((l) => l.who)).toEqual(['Satellite', 'Physics', 'Crowd', 'Folk', 'Referee', 'Referee']);
    expect(new Set(script.slice(0, 4).map((l) => `${l.voice.variant}-${l.voice.pitch}`)).size).toBe(4);
    expect(script.at(-1)).toMatchObject({ text: 'Ramesh bhai, ruk jaiye.', lang: 'hi-IN', advice: true });
    expect(debateScript(null)).toEqual([]);
  });
});
