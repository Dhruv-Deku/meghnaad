// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { speak, listen, setVoiceConfig, VoiceError, pickVoice, voiceFor } from './voice.js';

class FakeUtterance {
  constructor(text) { this.text = text; }
}

function installSynth() {
  const synth = {
    spoken: [],
    getVoices: () => [
      { name: 'English', lang: 'en-US' },
      { name: 'Heera', lang: 'en-IN' },
      { name: 'Kalpana', lang: 'hi-IN' },
    ],
    speak(u) { this.spoken.push(u); setTimeout(() => u.onend?.(), 0); },
    cancel() {},
    addEventListener() {},
    removeEventListener() {},
  };
  window.speechSynthesis = synth;
  window.SpeechSynthesisUtterance = FakeUtterance;
  return synth;
}

beforeEach(() => {
  setVoiceConfig({ sarvam: false, llm: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
  delete window.speechSynthesis;
  delete window.SpeechSynthesisUtterance;
});

describe('speak', () => {
  it('with sarvam:false uses speechSynthesis and never calls fetch', async () => {
    const synth = installSynth();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await speak('नमस्ते', 'hi-IN');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(synth.spoken).toHaveLength(1);
    expect(synth.spoken[0].voice.lang).toBe('hi-IN');
  });

  it('with sarvam:true, a 501 from /api/tts falls back to the browser for the rest of the session', async () => {
    const synth = installSynth();
    setVoiceConfig({ sarvam: true, llm: false });
    const fetchMock = vi.fn(() => Promise.resolve(new Response('{"error":"key not set"}', { status: 501 })));
    vi.stubGlobal('fetch', fetchMock);
    await speak('one', 'hi-IN');
    await speak('two', 'hi-IN');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(synth.spoken.map((u) => u.text)).toEqual(['one', 'two']);
  });

  it('resolves even when speechSynthesis is missing', async () => {
    await expect(speak('x', 'hi-IN')).resolves.toBeUndefined();
  });
});

describe('voiceFor', () => {
  it('finds an installed Hindi voice and reports a missing Gujarati one', async () => {
    installSynth();
    expect((await voiceFor('hi-IN')).name).toBe('Kalpana');
    expect(await voiceFor('gu-IN')).toBe(null);
  });
  it('is null without speechSynthesis', async () => {
    expect(await voiceFor('hi-IN')).toBe(null);
  });
});

describe('pickVoice', () => {
  it('prefers the exact language, then en-IN', () => {
    const voices = [{ lang: 'en-US' }, { lang: 'en-IN' }, { lang: 'hi-IN' }];
    expect(pickVoice(voices, 'hi-IN').lang).toBe('hi-IN');
    expect(pickVoice(voices, 'gu-IN').lang).toBe('en-IN');
    expect(pickVoice([{ lang: 'hi_IN' }], 'hi-IN').lang).toBe('hi_IN');
  });
});

describe('listen', () => {
  it('rejects with NoRecognition when the browser has no SpeechRecognition', async () => {
    const err = await listen('hi-IN').catch((e) => e);
    expect(err).toBeInstanceOf(VoiceError);
    expect(err.code).toBe('NoRecognition');
  });

  it('resolves with the final transcript and reports interim text', async () => {
    let rec;
    window.SpeechRecognition = class {
      constructor() { rec = this; }
      start() {
        setTimeout(() => {
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'आधा' }], { isFinal: false })] });
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'आधा घंटा' }], { isFinal: true })] });
          this.onend?.();
        }, 0);
      }
      stop() { this.onend?.(); }
      abort() {}
    };
    const interim = [];
    await expect(listen('hi-IN', { onInterim: (t) => interim.push(t) })).resolves.toBe('आधा घंटा');
    expect(rec.lang).toBe('hi-IN');
    expect(rec.interimResults).toBe(true);
    expect(interim).toContain('आधा');
  });

  it('rejects with Silence after 8 s with no speech', async () => {
    vi.useFakeTimers();
    window.SpeechRecognition = class {
      start() {}
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    };
    const p = listen('hi-IN');
    const assertion = expect(p).rejects.toMatchObject({ code: 'Silence' });
    await vi.advanceTimersByTimeAsync(8000);
    await assertion;
    vi.useRealTimers();
  });

  it('stops at the 15 s cap and keeps what was heard', async () => {
    vi.useFakeTimers();
    window.SpeechRecognition = class {
      start() {
        setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: 'mitti geeli' }], { isFinal: false })] }), 1000);
      }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    };
    const p = listen('hi-IN');
    await vi.advanceTimersByTimeAsync(15000);
    await expect(p).resolves.toBe('mitti geeli');
    vi.useRealTimers();
  });
});
