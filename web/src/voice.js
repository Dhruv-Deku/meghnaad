// All voice code lives here (docs/TEAM-GUIDE.md §11). Two calls:
//   speak(text, lang, { pitch, rate }) → Promise<void>
//   listen(lang, { onInterim })  → Promise<string>, rejects with VoiceError { code, fatal }
// Browser speech is the default. The Sarvam path (through our server, /api/tts and /api/stt) is used only
// when setVoiceConfig() was given { sarvam: true } from /api/config. Any Sarvam failure (501 key not set,
// 402 out of credit, timeout) switches that direction to the browser for the rest of the session.
// The browser never holds a key.

export const LISTEN_CAP_MS = 15000;
export const SILENCE_MS = 8000;
const SARVAM_TIMEOUT_MS = 8000;

export class VoiceError extends Error {
  constructor(code, message = code, { fatal = false } = {}) {
    super(message);
    this.name = 'VoiceError';
    this.code = code;
    this.fatal = fatal;
  }
}

let config = { sarvam: false, llm: false };
let ttsBroken = false;
let sttBroken = false;

export function setVoiceConfig(next) {
  config = { sarvam: false, llm: false, ...next };
  ttsBroken = false;
  sttBroken = false;
}

export const hasRecognition = () =>
  typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

// ---------- speak ----------

const norm = (l) => String(l || '').replace('_', '-').toLowerCase();

/** Exact language → same language family (hi) → en-IN → any English → first voice. */
export function pickVoice(voices, lang) {
  if (!voices?.length) return null;
  const want = norm(lang);
  const family = want.split('-')[0];
  return (
    voices.find((v) => norm(v.lang) === want) ||
    voices.find((v) => norm(v.lang).split('-')[0] === family) ||
    voices.find((v) => norm(v.lang) === 'en-in') ||
    voices.find((v) => norm(v.lang).startsWith('en')) ||
    voices[0]
  );
}

function loadVoices(synth) {
  const now = synth.getVoices?.() ?? [];
  if (now.length) return Promise.resolve(now);
  // getVoices() fills in asynchronously in Chrome: wait for voiceschanged, but never hang.
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener?.('voiceschanged', done);
      resolve(synth.getVoices?.() ?? []);
    };
    const timer = setTimeout(done, 1500);
    synth.addEventListener?.('voiceschanged', done);
  });
}

/**
 * The installed browser voice for this language family (hi-IN → any "hi" voice), or null when the
 * browser would fall back to another language. Used to warn when Windows has no Hindi voice.
 */
export async function voiceFor(lang) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return null;
  const voices = await loadVoices(synth);
  const family = norm(lang).split('-')[0];
  return voices.find((v) => norm(v.lang) === norm(lang)) || voices.find((v) => norm(v.lang).split('-')[0] === family) || null;
}

async function speakBrowser(text, lang, { pitch = 1, rate = 0.95 } = {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const Utterance = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : undefined;
  if (!synth || !Utterance) return;
  const voices = await loadVoices(synth);
  await new Promise((resolve) => {
    const u = new Utterance(text);
    u.lang = lang;
    u.voice = pickVoice(voices, lang);
    u.rate = rate;
    u.pitch = pitch;
    // Chrome sometimes never fires onend for an utterance; don't let the call hang on it.
    const guard = setTimeout(resolve, 3000 + text.length * 120);
    u.onend = () => { clearTimeout(guard); resolve(); };
    u.onerror = () => { clearTimeout(guard); resolve(); };
    synth.cancel?.();
    synth.speak(u);
  });
}

async function fetchWithTimeout(url, init, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function playAudio(src) {
  return new Promise((resolve, reject) => {
    const audio = new Audio(src);
    audio.onended = resolve;
    audio.onerror = () => reject(new Error('audio playback failed'));
    audio.play().catch(reject);
  });
}

// POST /api/tts { text, lang } -> audio/mpeg bytes (CONTRACT v3.2, Sarvam bulbul:v3). 501 without a key and
// 429 when the daily limit is used up: both drop to the browser voice for the rest of the session.
async function speakSarvam(text, lang) {
  const res = await fetchWithTimeout(
    '/api/tts',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang }) },
    SARVAM_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`/api/tts HTTP ${res.status}`);
  const type = res.headers.get('content-type') || '';
  if (type.includes('json')) {
    const body = await res.json();
    const b64 = body.audio || body.audios?.[0];
    if (!b64) throw new Error('/api/tts returned no audio');
    await playAudio(`data:audio/wav;base64,${b64}`);
    return;
  }
  const url = URL.createObjectURL(await res.blob());
  try {
    await playAudio(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function speak(text, lang = 'hi-IN', opts = {}) {
  if (!text) return;
  if (config.sarvam && !ttsBroken) {
    try {
      await speakSarvam(text, lang);
      return;
    } catch {
      ttsBroken = true;
    }
  }
  await speakBrowser(text, lang, opts);
}

export function stopSpeaking() {
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel?.();
}

// ---------- listen ----------

const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported']);

function listenBrowser(lang, { onInterim, maxMs = LISTEN_CAP_MS, silenceMs = SILENCE_MS, signal } = {}) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!SR) {
    return Promise.reject(new VoiceError('NoRecognition', 'This browser has no speech recognition. Use Chrome.', { fatal: true }));
  }
  return new Promise((resolve, reject) => {
    const rec = new SR();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    let finalText = '';
    let interimText = '';
    let heardAny = false;
    let errorCode = null;
    let settled = false;
    let capTimer;
    let lateTimer;

    const finish = (fn) => {
      if (settled) return;
      settled = true;
      clearTimeout(silenceTimer);
      clearTimeout(capTimer);
      clearTimeout(lateTimer);
      signal?.removeEventListener?.('abort', onAbort);
      fn();
    };

    const settle = () => {
      const text = (finalText + interimText).trim();
      if (text) return finish(() => resolve(text));
      if (errorCode === 'aborted-by-caller') return finish(() => reject(new VoiceError('Aborted')));
      if (errorCode === 'Silence' || errorCode === 'no-speech') return finish(() => reject(new VoiceError('Silence')));
      if (FATAL_ERRORS.has(errorCode)) {
        return finish(() => reject(new VoiceError('MicBlocked', `Microphone unavailable (${errorCode})`, { fatal: true })));
      }
      if (!heardAny && errorCode == null) return finish(() => reject(new VoiceError('Silence')));
      return finish(() => reject(new VoiceError('Failed', `Recognition failed (${errorCode ?? 'no result'})`)));
    };

    const silenceTimer = setTimeout(() => {
      if (heardAny) return;
      errorCode = 'Silence';
      try { rec.abort(); } catch { /* already stopped */ }
      settle();
    }, silenceMs);

    capTimer = setTimeout(() => {
      try { rec.stop(); } catch { /* already stopped */ }
      // In case onend never fires after stop().
      lateTimer = setTimeout(settle, 500);
    }, maxMs);

    function onAbort() {
      errorCode = 'aborted-by-caller';
      finalText = '';
      interimText = '';
      try { rec.abort(); } catch { /* already stopped */ }
      settle();
    }
    signal?.addEventListener?.('abort', onAbort);

    rec.onresult = (e) => {
      heardAny = true;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) finalText += `${r[0].transcript} `;
        else interim += r[0].transcript;
      }
      interimText = interim;
      onInterim?.((finalText + interimText).trim());
    };
    rec.onerror = (e) => { if (errorCode == null) errorCode = e.error; };
    rec.onend = () => settle();

    try {
      rec.start();
    } catch (err) {
      finish(() => reject(new VoiceError('Failed', err.message)));
    }
  });
}

// Sarvam STT: record until the speaker pauses, then send the audio to our server.
// POST /api/stt?lang=hi-IN&mode=codemix, body = the raw recording -> { transcript, languageCode, source }
// (CONTRACT v3.2, Sarvam saaras:v4). Clips stay under 15 s, the listen cap.
async function listenSarvam(lang, { onInterim, maxMs = LISTEN_CAP_MS, silenceMs = SILENCE_MS, signal } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('no recorder');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  const outcome = await new Promise((resolve) => {
    const buf = new Float32Array(analyser.fftSize);
    const started = performance.now();
    let spokeAt = 0;
    let lastLoud = 0;
    const tick = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
      const now = performance.now();
      if (rms > 0.03) {
        if (!spokeAt) { spokeAt = now; onInterim?.('…'); }
        lastLoud = now;
      }
      if (signal?.aborted) return stop('aborted');
      if (!spokeAt && now - started > silenceMs) return stop('silence');
      if (spokeAt && now - lastLoud > 1200) return stop('done');
      if (now - started > maxMs) return stop('done');
    }, 100);
    function stop(why) {
      clearInterval(tick);
      recorder.onstop = () => resolve(why);
      recorder.stop();
    }
    recorder.start();
  });
  stream.getTracks().forEach((t) => t.stop());
  ctx.close();

  if (outcome === 'aborted') throw new VoiceError('Aborted');
  if (outcome === 'silence') throw new VoiceError('Silence');
  const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
  const res = await fetchWithTimeout(`/api/stt?lang=${encodeURIComponent(lang)}&mode=codemix`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type },
    body: blob,
  }, SARVAM_TIMEOUT_MS);
  if (!res.ok) throw new Error(`/api/stt HTTP ${res.status}`);
  const body = await res.json();
  const text = String(body.transcript ?? body.text ?? '').trim();
  if (!text) throw new VoiceError('Silence');
  onInterim?.(text);
  return text;
}

export async function listen(lang = 'hi-IN', opts = {}) {
  if (config.sarvam && !sttBroken) {
    try {
      return await listenSarvam(lang, opts);
    } catch (err) {
      if (err instanceof VoiceError) throw err; // silence/abort are real outcomes, not Sarvam failures
      sttBroken = true;
    }
  }
  return listenBrowser(lang, opts);
}
