import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DEMO, createScriptedListen } from './demoScript.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('golden path A script', () => {
  it('follows the contract: 3 missed calls, the golden-path lines, haan to the read-back', () => {
    expect(DEMO.missedCalls).toBe(3);
    expect(DEMO.farmer.map((l) => l.text)).toEqual(expect.arrayContaining([
      'Do ghante moosladhaar hui.', 'Haan, khet mein paani bhar gaya.', 'Haan.',
    ]));
    expect(DEMO.farmer.every((l) => l.say && l.when)).toBe(true);
    expect(DEMO.timeMachine.text).toMatch(/June 2015.*123 millimetres.*Twenty-seven dry days.*No forecast.*wait.*Live/);
    expect(DEMO.jeera.text).toBe('Kal jeera boun?');
  });
});

describe('createScriptedListen', () => {
  it('answers in order, grows the interim word by word, and speaks each line in a lower voice', async () => {
    const speakFn = vi.fn(() => Promise.resolve());
    const lines = [
      { text: 'Aadha ghanta.', say: 'आधा घंटा।' },
      { text: 'Tez hui, phir halki.', say: 'तेज़ हुई, फिर हल्की।' },
    ];
    const listen = createScriptedListen(lines, { speakFn, wordMs: 100 });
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

describe('answers by question (golden path A against the real server)', () => {
  beforeEach(() => vi.useRealTimers());
  it('answers each question, the soil follow-up, and the read-back', async () => {
    const listen = createScriptedListen(DEMO.farmer, { wordMs: 0 });
    const ask = (prompt) => listen('hi-IN', { prompt });
    expect(await ask('Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Baarish kitni der hui?')).toBe('Do ghante moosladhaar hui.');
    expect(await ask('Baarish kitni tez thi? Halki, tez ya moosladhaar?')).toBe('Moosladhaar.');
    expect(await ask('Khet mein paani ruka? Mitti kitni geeli hai?')).toBe('Haan, khet mein paani bhar gaya.');
    expect(await ask('Mitti kitni geeli hai? Ek bitta?')).toBe('Haan, ek bitta geeli hai.');
    expect(await ask('Maine suna: do ghante moosladhaar baarish, mitti ek bitta geeli, khet mein paani bhara. Sahi hai?')).toBe('Haan.');
  });
  it('still answers the read-back when the server skips the follow-up', async () => {
    const listen = createScriptedListen(DEMO.farmer, { wordMs: 0 });
    await listen('hi-IN', { prompt: 'Baarish kitni der hui?' });
    await listen('hi-IN', { prompt: 'Baarish kitni tez thi?' });
    await listen('hi-IN', { prompt: 'Khet mein paani ruka? Mitti kitni geeli hai?' });
    expect(await listen('hi-IN', { prompt: 'Maine suna: mitti ek bitta geeli. Sahi hai?' })).toBe('Haan.');
  });
});
