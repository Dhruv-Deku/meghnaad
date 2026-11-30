// Sarvam AI speech (optional): speech-to-text (saaras) and text-to-speech (bulbul).
// A daily call limit protects the free credits on a public link; spoken lines are cached on disk,
// so the fixed questions and greetings are paid for once.
import { createHash } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const API = 'https://api.sarvam.ai';
const CACHE = join(tmpdir(), 'meghnaad-tts');
let day = '', used = 0;

export const sarvamEnabled = () => Boolean(process.env.SARVAM_API_KEY);

export function quota() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  const limit = Number(process.env.SARVAM_DAILY_LIMIT) || 200;
  return { used, limit, left: Math.max(0, limit - used) };
}

function spend() {
  const q = quota();
  if (q.left <= 0) { const e = new Error('daily Sarvam limit reached'); e.status = 429; e.expose = true; throw e; }
  used += 1;
}

async function call(path, init, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API}${path}`, { ...init, signal: ctrl.signal,
      headers: { 'api-subscription-key': process.env.SARVAM_API_KEY, ...(init.headers ?? {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(body?.error?.message ?? `Sarvam HTTP ${res.status}`); e.status = 502; e.expose = true; throw e; }
    return body;
  } finally {
    clearTimeout(t);
  }
}

/** audio: Buffer; lang: BCP-47 or 'unknown'; mode: transcribe | codemix | translit | translate | verbatim */
export async function speechToText(audio, { lang = 'unknown', mode = 'codemix', mime = 'audio/webm' } = {}) {
  spend();
  // Browsers record "audio/webm;codecs=opus"; Sarvam accepts the bare type only ("audio/webm").
  const type = String(mime || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const form = new FormData();
  form.append('file', new Blob([audio], { type }), `clip.${type.split('/')[1] || 'webm'}`);
  form.append('model', 'saaras:v4');
  form.append('language_code', lang);
  form.append('mode', mode);
  const j = await call('/speech-to-text', { method: 'POST', body: form }, 20_000);
  return { transcript: j.transcript ?? '', languageCode: j.language_code ?? null, source: 'sarvam saaras:v4' };
}

/** Returns { audio: Buffer (mp3), cached }. Identical lines come from the disk cache for free. */
export async function textToSpeech(text, { lang = 'hi-IN', speaker, pace = 1.0 } = {}) {
  const model = process.env.SARVAM_TTS_MODEL || 'bulbul:v3';
  const key = createHash('sha1').update(JSON.stringify([text, lang, speaker ?? '', pace, model])).digest('hex');
  const file = join(CACHE, `${key}.mp3`);
  if (existsSync(file)) return { audio: readFileSync(file), cached: true };
  spend();
  const j = await call('/text-to-speech', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, language_code: lang, model, pace, output_audio_codec: 'mp3', speech_sample_rate: 22050,
      ...(speaker ? { speaker } : {}) }) }, 20_000);
  const b64 = j.audios?.[0];
  if (!b64) { const e = new Error('Sarvam returned no audio'); e.status = 502; e.expose = true; throw e; }
  const audio = Buffer.from(b64, 'base64');
  try { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, audio); } catch { /* cache is best-effort */ }
  return { audio, cached: false };
}

// ---------- languages and translation ----------
// Sarvam speaks 11 languages (bulbul:v3) and hears and translates 23 (saaras:v4, sarvam-translate:v1).
export const VOICE_LANGS = ['hi-IN', 'gu-IN', 'en-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'pa-IN', 'od-IN'];
export const ALL_LANGS = [...VOICE_LANGS, 'as-IN', 'ur-IN', 'ne-IN', 'kok-IN', 'ks-IN', 'sd-IN', 'sa-IN', 'sat-IN', 'mni-IN', 'brx-IN', 'mai-IN', 'doi-IN'];
const memo = new Map();

/**
 * Sarvam translation, cached in memory and on disk (each sentence is paid for once). mayura:v1 in its
 * formal mode for the 11 spoken languages, sarvam-translate:v1 for the rest. Formal, because the
 * colloquial modes mix in English words and once turned "hail" into plain "rain" in Tamil. Digits stay
 * digits (numerals_format international).
 */
export async function translate(text, { source = 'en-IN', target }) {
  if (!text || source === target) return text;
  const key = createHash('sha1').update(JSON.stringify(['formal-v2', text, source, target])).digest('hex');
  if (memo.has(key)) return memo.get(key);
  const file = join(CACHE, `tr-${key}.txt`);
  if (existsSync(file)) { const t = readFileSync(file, 'utf8'); memo.set(key, t); return t; }
  spend();
  const mayura = VOICE_LANGS.includes(source) && VOICE_LANGS.includes(target);
  const body = { input: text.slice(0, 1900), source_language_code: source, target_language_code: target, numerals_format: 'international',
    ...(mayura ? { model: 'mayura:v1', mode: 'formal', speaker_gender: 'Male' } : { model: 'sarvam-translate:v1' }) };
  const j = await call('/translate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, 15_000);
  const out = String(j.translated_text ?? '').trim();
  if (!out) { const e = new Error('Sarvam returned no translation'); e.status = 502; e.expose = true; throw e; }
  memo.set(key, out);
  try { mkdirSync(CACHE, { recursive: true }); writeFileSync(file, out); } catch { /* cache is best-effort */ }
  return out;
}
