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

/**
 * The n-th installed voice of this language family (en-IN first, then other Englishes), so several speakers
 * can sound like different people; the usual voice when there is only one.
 */
export function pickVariant(voices, lang, variant) {
  const family = norm(lang).split('-')[0];
  const pool = (voices ?? []).filter((v) => norm(v.lang).split('-')[0] === family)
    .sort((a, b) => (norm(b.lang) === norm(lang)) - (norm(a.lang) === norm(lang)));
  return pool.length ? pool[variant % pool.length] : pickVoice(voices, lang);
}

// Chrome drops an utterance spoken right after cancel(): it "ends" at once without a sound. Remember the last
// cancel, wait a moment after it, and say a dropped line once more.
let cancelledAt = 0;
const AFTER_CANCEL_MS = 250;

function speakOnce(synth, Utterance, voices, text, lang, { pitch, rate, variant }) {
  return new Promise((resolve) => {
    const u = new Utterance(text);
    u.lang = lang;
    u.voice = variant == null ? pickVoice(voices, lang) : pickVariant(voices, lang, variant);
    u.rate = rate;
    u.pitch = pitch;
    let started = false;
    u.onstart = () => { started = true; };
    // Chrome sometimes never fires onend for an utterance; don't let the call hang on it.
    const guard = setTimeout(() => resolve({ started: true }), 3000 + text.length * 120);
    u.onend = () => { clearTimeout(guard); resolve({ started }); };
    // Resolve with the reason, so the call can say MEGHNAAD's voice didn't play.
    u.onerror = (e) => { clearTimeout(guard); resolve({ started: true, error: e?.error && e.error !== 'interrupted' && e.error !== 'canceled' ? e.error : null }); };
    const go = () => synth.speak(u);
    const wait = Math.max(0, cancelledAt + AFTER_CANCEL_MS - Date.now());
    if (synth.speaking || synth.pending) {
      synth.cancel?.();
      cancelledAt = Date.now();
      setTimeout(go, AFTER_CANCEL_MS);
    } else if (wait) {
      setTimeout(go, wait);
    } else {
      go();
    }
  });
}

async function speakBrowser(text, lang, { pitch = 1, rate = 0.95, variant = null } = {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const Utterance = typeof window !== 'undefined' ? window.SpeechSynthesisUtterance : undefined;
  if (!synth || !Utterance) return;
  const voices = await loadVoices(synth);
  let r = await speakOnce(synth, Utterance, voices, text, lang, { pitch, rate, variant });
  if (!r.started) {                                   // dropped, not spoken: once more, after a pause
    await new Promise((ok) => setTimeout(ok, AFTER_CANCEL_MS));
    r = await speakOnce(synth, Utterance, voices, text, lang, { pitch, rate, variant });
  }
  return r.error ? { error: r.error } : undefined;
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

// The languages Sarvam's voice speaks (bulbul:v3); the others it hears and translates but cannot say aloud.
const SARVAM_VOICES = new Set(['hi-IN', 'gu-IN', 'en-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'pa-IN', 'od-IN']);

/** opts: { pitch, rate } for the browser voice; { browser: true, variant: n } to use the n-th browser voice
 * even when Sarvam is on (the Megh Sabha's agents each sound like someone else). */
export async function speak(text, lang = 'hi-IN', opts = {}) {
  if (!text) return;
  if (config.sarvam && !ttsBroken && !opts.browser && SARVAM_VOICES.has(lang)) {
    try {
      await speakSarvam(text, lang);
      return undefined;
    } catch {
      ttsBroken = true;
    }
  }
  return speakBrowser(text, lang, opts);
}

export function stopSpeaking() {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  window.speechSynthesis.cancel?.();
  cancelledAt = Date.now();
}

// ---------- listen ----------

const MIC_ERRORS = new Set(['not-allowed', 'audio-capture']);
const SERVICE_ERRORS = new Set(['service-not-allowed', 'language-not-supported', 'bad-grammar']);
/** After the farmer's last word, this much quiet ends the answer (farmers pause mid-sentence). */
export const END_PAUSE_MS = 1600;

// \p{M} keeps Devanagari and Gujarati vowel signs inside their words ("बारिश" stays one word).
const words = (t) => String(t ?? '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);

/**
 * True when `text` is mostly MEGHNAAD's own question coming back through the microphone (laptop speakers),
 * not an answer: at least 3 words, 70% of them from the question, covering 40% of the question. A short
 * answer that reuses the question's words ("tez thi") is not an echo.
 */
export function isEcho(text, prompts = []) {
  const said = words(text);
  if (said.length < 3) return false;
  return prompts.some((p) => {
    const q = words(p);
    if (!q.length) return false;
    const qs = new Set(q);
    const inPrompt = said.filter((w) => qs.has(w)).length;
    const covered = new Set(said.filter((w) => qs.has(w))).size;
    return inPrompt / said.length >= 0.7 && covered / qs.size >= 0.4;
  });
}

/**
 * One listening turn with the browser's speech recognition. The turn stays open for the whole silence window:
 * Chrome often ends a session early (after a sound it could not transcribe, or for no clear reason), so an early
 * end with nothing heard starts a new session instead of counting as silence. Recognition runs continuously and
 * the answer ends END_PAUSE_MS after the last words, so a pause mid-sentence doesn't cut the farmer off.
 * Rejects with Silence (nothing said for silenceMs), Failed (speech heard but not understood, or the speech
 * service keeps failing), MicBlocked (fatal), or Aborted.
 */
function listenBrowser(lang, { onInterim, maxMs = LISTEN_CAP_MS, silenceMs = SILENCE_MS, signal, ignore = [] } = {}) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  if (!SR) {
    return Promise.reject(new VoiceError('NoRecognition', 'This browser has no speech recognition. Use Chrome.', { fatal: true }));
  }
  return new Promise((resolve, reject) => {
    let rec = null;
    let text = '';          // what the farmer has said so far this turn (echoes removed)
    let speechSeen = false; // the browser heard a voice, even if it made no words of it
    let networkErrors = 0;
    let settled = false;
    let pauseTimer;
    let restartTimer;
    const started = Date.now();

    const finish = (fn) => {
      if (settled) return;
      settled = true;
      clearTimeout(silenceTimer);
      clearTimeout(capTimer);
      clearTimeout(pauseTimer);
      clearTimeout(restartTimer);
      signal?.removeEventListener?.('abort', onAbort);
      try { rec?.abort(); } catch { /* already stopped */ }
      fn();
    };
    const done = () => (text ? finish(() => resolve(text)) : null);
    const fail = (code, message, extra) => finish(() => reject(new VoiceError(code, message, extra)));

    // Nothing said for the whole window: silence, or a voice we could not make out.
    const silenceTimer = setTimeout(() => {
      if (text) return;
      if (speechSeen) fail('Failed', 'Heard something but could not make out the words');
      else fail('Silence');
    }, silenceMs);
    // Hard cap on one answer: keep what was heard.
    const capTimer = setTimeout(() => (text ? done() : fail(speechSeen ? 'Failed' : 'Silence')), maxMs);

    function onAbort() { fail('Aborted'); }
    signal?.addEventListener?.('abort', onAbort);

    function startSession() {
      if (settled) return;
      let lastError = null;
      const r = new SR();
      rec = r;
      r.lang = lang;
      r.interimResults = true;
      r.continuous = true;
      r.maxAlternatives = 1;
      r.onspeechstart = () => { speechSeen = true; };
      r.onresult = (e) => {
        if (rec !== r || settled) return;
        speechSeen = true;
        let heard = '';
        for (let i = 0; i < e.results.length; i++) heard += `${e.results[i][0].transcript} `;
        heard = heard.trim();
        if (isEcho(heard, ignore)) return; // MEGHNAAD's own voice, not an answer
        // Drop a leading echo of the question if the answer follows it in the same session.
        const parts = Array.from(e.results, (x) => x[0].transcript.trim()).filter((x) => x && !isEcho(x, ignore));
        text = parts.join(' ').trim();
        if (!text) return;
        onInterim?.(text);
        clearTimeout(pauseTimer);
        pauseTimer = setTimeout(done, END_PAUSE_MS);
      };
      r.onerror = (e) => { lastError = e.error; };
      r.onend = () => {
        if (rec !== r || settled) return;
        if (MIC_ERRORS.has(lastError)) return fail('MicBlocked', `Microphone unavailable (${lastError})`, { fatal: true });
        if (SERVICE_ERRORS.has(lastError)) return fail('Unavailable', `The browser's speech service refused (${lastError}).`, { fatal: true });
        if (text) return done();
        if (lastError === 'network' && ++networkErrors >= 3) {
          return fail('Unavailable', "The browser couldn't reach its speech service (it needs the internet).", { fatal: true });
        }
        if (Date.now() - started >= silenceMs) return; // the silence timer decides
        // Ended early with nothing: keep the farmer's turn open with a fresh session.
        restartTimer = setTimeout(startSession, 150);
      };
      try {
        r.start();
      } catch (err) {
        fail('Unavailable', `Listening couldn't start (${err.message}).`, { fatal: true });
      }
    }
    startSession();
  });
}

// Sarvam STT: record until the speaker pauses, then send the audio to our server.
// POST /api/stt?lang=hi-IN&mode=codemix, body = the raw recording -> { transcript, languageCode, source }
// (CONTRACT v3.2, Sarvam saaras:v4). Clips stay under 15 s, the listen cap.
async function listenSarvam(lang, { onInterim, maxMs = LISTEN_CAP_MS, silenceMs = SILENCE_MS, signal, ignore = [], detect = false, onLang } = {}) {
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
    let loudMs = 0; // a click or the tail of MEGHNAAD's voice is not speech: it takes 300 ms of sound
    const tick = setInterval(() => {
      analyser.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length);
      const now = performance.now();
      if (rms > 0.03) {
        loudMs += 100;
        if (!spokeAt && loudMs >= 300) { spokeAt = now; onInterim?.('…'); }
        lastLoud = now;
      }
      if (signal?.aborted) return stop('aborted');
      if (!spokeAt && now - started > silenceMs) return stop('silence');
      if (spokeAt && now - lastLoud > END_PAUSE_MS) return stop('done');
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
  // detect: Sarvam works out the language itself, so a farmer who speaks Tamil is heard (and answered) in Tamil.
  const res = await fetchWithTimeout(`/api/stt?lang=${encodeURIComponent(detect ? 'unknown' : lang)}&mode=codemix`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type },
    body: blob,
  }, SARVAM_TIMEOUT_MS);
  if (!res.ok) throw new Error(`/api/stt HTTP ${res.status}`);
  const body = await res.json();
  const text = String(body.transcript ?? body.text ?? '').trim();
  if (!text || isEcho(text, ignore)) throw new VoiceError('Failed', 'Heard something but could not make out the words');
  if (body.languageCode) onLang?.(body.languageCode);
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
