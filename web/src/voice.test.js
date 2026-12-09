// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { speak, listen, setVoiceConfig, VoiceError, pickVoice, voiceFor , isEcho } from './voice.js';

class FakeUtterance {
  constructor(text) { this.text = text; }
}

// Like Chrome: a spoken utterance fires start, then end. `drop` utterances only fire end (Chrome after cancel()).
function installSynth({ drop = 0 } = {}) {
  const synth = {
    spoken: [],
    getVoices: () => [
      { name: 'English', lang: 'en-US' },
      { name: 'Heera', lang: 'en-IN' },
      { name: 'Kalpana', lang: 'hi-IN' },
    ],
    speak(u) {
      this.spoken.push(u);
      const dropped = this.spoken.length <= drop;
      setTimeout(() => { if (!dropped) u.onstart?.(); u.onend?.(); }, 0);
    },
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

  it('says a line again when Chrome drops it (it ends without ever starting)', async () => {
    const synth = installSynth({ drop: 1 });
    await speak('Satellites saw rain.', 'en-IN', { browser: true, variant: 1 });
    expect(synth.spoken.map((u) => u.text)).toEqual(['Satellites saw rain.', 'Satellites saw rain.']);
  });

  it('gives each variant a different voice of the same language family, the exact language first', async () => {
    const synth = installSynth();
    await speak('a', 'en-IN', { browser: true, variant: 0 });
    await speak('b', 'en-IN', { browser: true, variant: 1 });
    await speak('c', 'en-IN', { browser: true, variant: 2 });
    expect(synth.spoken.map((u) => u.voice.name)).toEqual(['Heera', 'English', 'Heera']);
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

describe('listen keeps the farmer\'s turn open (Chrome ends sessions early)', () => {
  const result = (text, isFinal = true) => Object.assign([{ transcript: text }], { isFinal });
  let made;
  const install = (script) => {
    made = 0;
    window.SpeechRecognition = class {
      constructor() { made += 1; this.n = made; }
      start() { script(this); }
      stop() { setTimeout(() => this.onend?.(), 0); }
      abort() { setTimeout(() => this.onend?.(), 0); }
    };
  };

  it('restarts when a session ends early with nothing heard, and says Silence only after 8 s', async () => {
    vi.useFakeTimers();
    install((rec) => setTimeout(() => rec.onend?.(), 500)); // Chrome gives up after half a second
    const p = listen('hi-IN');
    let done = false;
    p.catch(() => { done = true; });
    await vi.advanceTimersByTimeAsync(3000);
    expect(done).toBe(false);
    expect(made).toBeGreaterThan(2);
    const assertion = expect(p).rejects.toMatchObject({ code: 'Silence' });
    await vi.advanceTimersByTimeAsync(5500);
    await assertion;
    vi.useRealTimers();
  });

  it('counts speech that was heard but not understood as a failed recognition, not silence', async () => {
    vi.useFakeTimers();
    install((rec) => {
      setTimeout(() => rec.onspeechstart?.(), 300);
      setTimeout(() => rec.onend?.(), 1200);
    });
    const p = listen('hi-IN');
    const assertion = expect(p).rejects.toMatchObject({ code: 'Failed' });
    await vi.advanceTimersByTimeAsync(8500);
    await assertion;
    vi.useRealTimers();
  });

  it('waits for a pause, so an answer spoken in two breaths arrives whole', async () => {
    vi.useFakeTimers();
    install((rec) => {
      setTimeout(() => rec.onresult?.({ resultIndex: 0, results: [result('दो घंटे')] }), 1000);
      setTimeout(() => rec.onresult?.({ resultIndex: 1, results: [result('दो घंटे'), result('मूसलाधार')] }), 2000);
    });
    const p = listen('hi-IN');
    let value;
    p.then((v) => { value = v; });
    await vi.advanceTimersByTimeAsync(2500);
    expect(value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1500);
    expect(value).toBe('दो घंटे मूसलाधार');
    vi.useRealTimers();
  });

  it('ignores MEGHNAAD\'s own question coming back through the mic, but not a short answer that reuses its words', async () => {
    expect(isEcho('बारिश कितनी देर हुई', ['Baarish kitni der hui?', 'बारिश कितनी देर हुई?'])).toBe(true);
    expect(isEcho('तेज़ थी', ['बारिश कितनी तेज़ थी? हल्की, तेज़ या मूसलाधार?'])).toBe(false);
    expect(isEcho('दो घंटे मूसलाधार हुई', ['बारिश कितनी देर हुई?'])).toBe(false);
    vi.useFakeTimers();
    install((rec) => {
      setTimeout(() => rec.onresult?.({ resultIndex: 0, results: [result('बारिश कितनी देर हुई')] }), 500);
      setTimeout(() => rec.onresult?.({ resultIndex: 1, results: [result('बारिश कितनी देर हुई'), result('दो घंटे')] }), 4000);
    });
    const p = listen('hi-IN', { ignore: ['Baarish kitni der hui?', 'बारिश कितनी देर हुई?'] });
    await vi.advanceTimersByTimeAsync(7000);
    await expect(p).resolves.toBe('दो घंटे');
    vi.useRealTimers();
  });

  it('gives up after repeated network errors instead of looping', async () => {
    vi.useFakeTimers();
    install((rec) => setTimeout(() => { rec.onerror?.({ error: 'network' }); rec.onend?.(); }, 100));
    const p = listen('hi-IN');
    const assertion = expect(p).rejects.toMatchObject({ code: 'Unavailable', fatal: true });
    await vi.advanceTimersByTimeAsync(2000);
    await assertion;
    expect(made).toBe(3);
    vi.useRealTimers();
  });
});
