import { describe, expect, it } from 'vitest';
import { normalise, stageCommand } from './stage.js';

describe('stage commands', () => {
  it('reads what Wispr Flow types, punctuation and capitals included', () => {
    expect(normalise('Open the Time Machine.')).toBe('open the time machine');
    expect(stageCommand('Open the Time Machine.')).toEqual({ type: 'tab', tab: 'tm' });
  });

  it('runs the finale moments', () => {
    expect(stageCommand('What does a false start cost? Show the seed.')).toEqual({ type: 'seed' });
    expect(stageCommand("Let's beat the Sabha.")).toEqual({ type: 'voteOpen' });
    expect(stageCommand('Reveal the answer.')).toEqual({ type: 'voteReveal' });
    expect(stageCommand('Close the vote.')).toEqual({ type: 'voteClose' });
    expect(stageCommand('Where is it raining right now?')).toEqual({ type: 'rainingNow' });
    expect(stageCommand('Show the real farmers.')).toEqual({ type: 'realReports', on: true });
    expect(stageCommand('Hide the real reports')).toEqual({ type: 'realReports', on: false });
  });

  it('picks a place by number, with an optional crop', () => {
    expect(stageCommand('Pick number two.')).toEqual({ type: 'pick', n: 2, crop: null });
    expect(stageCommand('Take the first one for cumin')).toEqual({ type: 'pick', n: 1, crop: 'jeera' });
    expect(stageCommand('option 3 groundnut')).toEqual({ type: 'pick', n: 3, crop: 'groundnut' });
    expect(stageCommand('pick number two for wheat')).toEqual({ type: 'pick', n: 2, crop: 'wheat' });
    // The Sabha only decides groundnut, jeera and wheat: another crop is not passed on (it would be refused).
    expect(stageCommand('pick number two for rice')).toEqual({ type: 'pick', n: 2, crop: null });
  });

  it('moves between pages and panels', () => {
    expect(stageCommand('Go to the proof page')).toEqual({ type: 'route', path: '/proof' });
    expect(stageCommand('Open the live console')).toEqual({ type: 'route', path: '/console' });
    expect(stageCommand('Open the method page')).toEqual({ type: 'route', path: '/how' });
    expect(stageCommand('Back to the map')).toEqual({ type: 'close' });
    expect(stageCommand('Hide the phone')).toEqual({ type: 'phone', on: false });
    expect(stageCommand('Show the Megh Sabha')).toEqual({ type: 'sabha', on: true });
    expect(stageCommand('Watch the demo')).toEqual({ type: 'startDemo' });
    expect(stageCommand('Stop the demo')).toEqual({ type: 'stopDemo' });
  });

  it('sends a bottle-gauge reading as it was said', () => {
    expect(stageCommand('Bottle mein teen nishaan.')).toEqual({ type: 'gauge', text: 'Bottle mein teen nishaan' });
    expect(stageCommand('3 marks in the bottle')).toEqual({ type: 'gauge', text: '3 marks in the bottle' });
    expect(stageCommand('बोतल में 3 निशान')).toEqual({ type: 'gauge', text: 'बोतल में 3 निशान' });
    expect(stageCommand('Show the bottle')).toBeNull();
  });

  it('does nothing when a sentence only mentions a page or a panel', () => {
    for (const t of ['Here is the proof: thirty years of IMD gauge data.', 'Let me tell you the story of Ramesh from Chital.',
      'One acre needs forty kilos of seed.', 'Thunder and lightning kill farmers every monsoon.', 'We tested it with real farmers this week.',
      'Two marks on the bottle mean twenty millimetres.', 'Our console shows every number with its source.']) expect(stageCommand(t)).toBeNull();
    expect(stageCommand('Here is the proof. Open the proof page.')).toEqual({ type: 'route', path: '/proof' });
    expect(stageCommand('Okay MEGHNAAD, open the time machine.')).toEqual({ type: 'tab', tab: 'tm' });
  });

  it('lets the Sabha argue out loud', () => {
    expect(stageCommand('Let the Sabha argue.')).toEqual({ type: 'debate' });
    expect(stageCommand('Hear them argue')).toEqual({ type: 'debate' });
    expect(stageCommand('Hear the council')).toEqual({ type: 'debate' });
    expect(stageCommand('Show the Megh Sabha')).toEqual({ type: 'sabha', on: true });
  });

  it('ignores anything that is not a command', () => {
    expect(stageCommand('')).toBeNull();
    expect(stageCommand('thank you everyone')).toBeNull();
  });
});
