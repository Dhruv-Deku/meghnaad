import { describe, it, expect } from 'vitest';
import { consoleStage, STAGES } from './stages.js';

describe('consoleStage', () => {
  it('follows the call from the missed call to the advice', () => {
    expect(STAGES).toHaveLength(5);
    expect(consoleStage('idle')).toBe(-1);
    expect(consoleStage('ringing')).toBe(0);
    expect(consoleStage('asking')).toBe(1);
    expect(consoleStage('routing')).toBe(1);
    expect(consoleStage('answer')).toBe(1);
    expect(consoleStage('submitting')).toBe(1);
    expect(consoleStage('readBack')).toBe(2);
    expect(consoleStage('whichPart')).toBe(2);
    expect(consoleStage('confirmed', { confirmed: true })).toBe(3);
    expect(consoleStage('confirmed', { confirmed: true, adviceDone: true })).toBe(4);
  });
  it('a call that ended without a report goes back to the start', () => {
    expect(consoleStage('ended')).toBe(-1);
    expect(consoleStage('error')).toBe(-1);
  });
});
