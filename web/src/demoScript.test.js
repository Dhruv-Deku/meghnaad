import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DEMO, createScriptedListen } from './demoScript.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('golden path A script', () => {
  it('follows the guide: 2 missed calls, Ramesh answers, says haan to the read-back', () => {
    expect(DEMO.missedCalls).toBe(2);
    expect(DEMO.farmer.map((l) => l.text)).toEqual([
      'Aadha ghanta.',
      'Tez hui, phir halki.',
      'Paani nahi ruka, mitti ek bitta geeli hai.',
      'Haan.',
    ]);
    expect(DEMO.farmer.every((l) => l.say)).toBe(true);
    expect(DEMO.timeMachine.text).toMatch(/June 2015.*123 mm.*Twenty-seven dry days.*wait/);
  });
});

describe('createScriptedListen', () => {
  it('answers in order, grows the interim word by word, and speaks each line in a lower voice', async () => {
    const speakFn = vi.fn(() => Promise.resolve());
    const listen = createScriptedListen(DEMO.farmer, { speakFn, wordMs: 100 });
    const interim = [];
    const p = listen('hi-IN', { onInterim: (t) => interim.push(t) });
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p).resolves.toBe('Aadha ghanta.');
    expect(interim).toEqual(['Aadha', 'Aadha ghanta.']);
    expect(speakFn).toHaveBeenCalledWith('आधा घंटा।', 'hi-IN', { pitch: 0.8, rate: 1 });

    const p2 = listen('hi-IN');
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p2).resolves.toBe('Tez hui, phir halki.');
  });

  it('repeats the last line once the script runs out', async () => {
    const listen = createScriptedListen([{ text: 'Haan.' }], { wordMs: 10 });
    const a = listen('hi-IN');
    await vi.advanceTimersByTimeAsync(100);
    const b = listen('hi-IN');
    await vi.advanceTimersByTimeAsync(100);
    await expect(a).resolves.toBe('Haan.');
    await expect(b).resolves.toBe('Haan.');
  });

  it('rejects with code Aborted when the call is hung up', async () => {
    const listen = createScriptedListen(DEMO.farmer, { wordMs: 100 });
    const ctrl = new AbortController();
    const p = listen('hi-IN', { signal: ctrl.signal });
    const assertion = expect(p).rejects.toMatchObject({ code: 'Aborted' });
    ctrl.abort();
    await vi.advanceTimersByTimeAsync(200);
    await assertion;
  });
});
