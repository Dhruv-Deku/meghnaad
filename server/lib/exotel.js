// Keypad phones on a real phone line (Exotel), no Android bridge phone needed (docs/PHONE-LINE.md).
// The call flow built in Exotel's App Bazaar calls these hooks; every hook URL carries EXOTEL_HOOK_KEY,
// because Exotel cannot send a header.
//   greet   Greeting "text from URL": a waiting answer to the caller's last spoken message, then the menu
//   key     Passthru (sync) after Gather: 1, 2 or 3 files light, heavy or very heavy rain on the caller's
//           village (200 = Exotel's choice A: say it). No key means the caller wants to speak (302 = choice B).
//   say     Greeting "text from URL": what the key press did
//   speak   Greeting "text from URL": "speak after the beep", before the Voicemail applet
//   voice   Passthru after Voicemail, or the Voicemail's own callback: the recording is fetched when Exotel has
//           it (usually 1-5 minutes after the call), heard by Sarvam and answered by the same brain as the chat.
//           The answer is spoken at the start of the caller's next call, or at once by a call back when the
//           Exotel API keys are set (EXOTEL_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN, EXOTEL_CALLER_ID, EXOTEL_ANSWER_APP).
//   answer  Greeting "text from URL" in the call-back flow: the waiting answer
// Spoken lines are Sarvam's Hindi voice as 8 kHz WAV (the format Exotel plays), served by the audio hook;
// without Sarvam, or when it is slow, the hook returns the text and Exotel reads it with its own voice.
// Numbers stay on this server; the map, the reports and the stage only ever see a hash or nothing.
import { createHash } from 'node:crypto';
import { sarvamEnabled, textToSpeech, speechToText, translate } from './sarvam.js';
import { lineCaller, lineKey, lineText, cleanNumber, PHONE_SAY, smsSummary, setDialer } from './phone.js';
import { forecast } from './live.js';
import { dueReminders, markReminder } from './reminders.js';
import { ask, searchPlaces } from './ask.js';
import { broadcast } from './events.js';

export const lineEnabled = () => Boolean(process.env.EXOTEL_HOOK_KEY);
export const hookKeyOk = (key) => lineEnabled() && typeof key === 'string' && key === process.env.EXOTEL_HOOK_KEY;

const WAV = { codec: 'wav', rate: 8000 };
let speakWaitMs = 4000;          // Exotel waits for a greeting URL; past this it gets the text instead of the voice
let retryMs = 15_000;            // recordings appear 1-5 minutes after the call (15 at peak)
let tries = 60;
let fetchAudio = fetchRecording; // replaced in tests
// Roman Hinglish ("translit"): the word rules were built and tested on it.
let hear = (audio, mime) => speechToText(audio, { lang: 'unknown', mode: 'translit', mime });

// ---------- what the line says (Roman Hindi: Sarvam speaks it well, and Exotel's own voice can read it) ----------
const LINE = {
  menu: (v) => `Namaste, yeh Meghnaad hai. Aapka gaon: ${v}. Baarish hui ho to button dabaiye: ek, halki. Do, tez. Teen, moosladhaar. Kuch poochhna ya batana ho, to koi button mat dabaiye.`,
  answerFirst: (a) => `Aapke pichhle sandesh ka jawab. ${a}`,
  // Live (the Voicebot applet streams the call to lib/linestream.js): the caller just speaks after this line.
  live: 'Boliye, main sun raha hoon. Baarish ki khabar dijiye, ya koi sawaal poochhiye.',
  speak: (callBack) => `Beep ke baad boliye. Jaise: do ghante tez baarish hui. Ya: kal baarish hogi? Gaon badalna ho to boliye: mera gaon, aur gaon ka naam. Bolkar phone rakh dijiye. ${callBack ? 'Ek do minute mein hum call karke jawab sunayenge.' : 'Jawab agli call par sunayenge.'}`,
  thanks: 'Dhanyavaad. Meghnaad.',
  notHeard: 'Maaf kijiye, aapki baat samajh nahi aayi. Phir se call karke dheere boliye.',
  noAnswer: 'Abhi aapke liye koi naya jawab nahi hai. Dhanyavaad.',
};

/** A phone hears a line once: no "MEGHNAAD:", no long bracketed hints about the app's buttons, at most about 25 seconds. */
export function forPhone(text) {
  let t = String(text ?? '').replace(/^MEGHNAAD:\s*/i, '').replace(/\s*\([^)]{60,}\)/g, '').replace(/\s+/g, ' ').trim()
    .replace(/\bKVK\b/g, 'Krishi Vigyan Kendra');     // the voice reads "KVK" as "kiwi"
  if (t.length > 420) {
    const cut = t.slice(0, 420);
    const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('। '), cut.lastIndexOf('? '));
    t = end > 120 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}.`;
  }
  return t;
}
const langOf = (t) => (/[઀-૿]/.test(t) ? 'gu-IN' : 'hi-IN');

// ---------- spoken lines: Sarvam's voice as a WAV URL, or the text for Exotel's own voice ----------
const lines = new Map();         // id -> text (the audio hook speaks only lines this server chose)
const idOfLine = (t) => createHash('sha1').update(t).digest('hex').slice(0, 20);

function rememberLine(t) {
  const id = idOfLine(t);
  lines.delete(id);
  lines.set(id, t);
  if (lines.size > 500) lines.delete(lines.keys().next().value);
  return id;
}

/** The greeting-URL body for a line: the WAV's URL when Sarvam has made it in time, else the text itself. */
async function spoken(text, hookBase) {
  const t = forPhone(text);
  if (!sarvamEnabled() || !hookBase || !t) return t;
  const id = rememberLine(t);
  const made = textToSpeech(t, { lang: langOf(t), ...WAV });
  made.catch(() => {});        // a late voice still lands in the disk cache for the next caller
  try {
    await Promise.race([made, new Promise((_, no) => setTimeout(() => no(new Error('slow')), speakWaitMs))]);
    return `${hookBase}/audio/${id}.wav`;
  } catch {
    return t;
  }
}

/** The audio hook: the WAV of a line this server chose to say (nothing else can be made to speak). */
export async function audioFile(file) {
  const t = lines.get(String(file ?? '').replace(/\.wav$/, ''));
  if (!t || !sarvamEnabled()) return null;
  return (await textToSpeech(t, { lang: langOf(t), ...WAV })).audio;
}

// ---------- callers ----------
let place = null;
async function defaultPlace() {
  if (place) return place;
  const found = (await searchPlaces(process.env.LINE_DEFAULT_PLACE || 'Chital'))[0];
  if (found) place = { village: found.name, lat: found.lat, lon: found.lon, district: found.district ?? null, state: found.state ?? null };
  return place;
}
export const lineDefaultPlace = () => defaultPlace();
const fromOf = (p) => p.CallFrom ?? p.From ?? '';
const sidOf = (p) => String(p.CallSid ?? '').slice(0, 64);

// Exotel may ask a greeting URL twice (HEAD, then GET): one call gets one answer, and a waiting answer is used once.
const memo = new Map();          // `${hook}:${CallSid}` -> { body, at }
async function once(hook, p, make) {
  const k = `${hook}:${sidOf(p)}`;
  const now = Date.now();
  for (const [key, v] of memo) if (now - v.at > 5 * 60e3) memo.delete(key);
  if (sidOf(p) && memo.has(k)) return memo.get(k).body;
  const body = await make();
  if (sidOf(p)) memo.set(k, { body, at: now });
  return body;
}

const afterKey = new Map();      // CallSid -> what the key press did
const waiting = new Map();       // number -> { text, at }: the answer to a spoken message, until the next call
const stats = { calls: 0, keys: 0, messages: 0, heard: 0, notHeard: 0, callBacks: 0, live: { calls: 0, heard: 0, notHeard: 0, keys: 0 } };
/** Counts of the live conversation (lib/linestream.js). */
export const noteLive = (k) => { stats.live[k] = (stats.live[k] ?? 0) + 1; };
const takeAnswer = (num) => {
  const w = waiting.get(num);
  waiting.delete(num);
  return w && Date.now() - w.at < 24 * 3600e3 ? w.text : null;
};

/** What the line knows about the caller's place, said before anything is asked: today's and tomorrow's rain. */
// The greeting's rain line, kept for 10 minutes per place: a second caller from the same village hears it at once.
const statusKept = new Map();
export async function rainStatus(place, lang = 'hi-IN') {
  if (!place) return '';
  const key = `${lang}|${place.village}|${Number(place.lat).toFixed(2)}|${Number(place.lon).toFixed(2)}|${new Date().toDateString()}`;
  const kept = statusKept.get(key);
  if (kept && Date.now() - kept.at < 10 * 60e3) return kept.text;
  const text = await rainStatusNow(place, lang);
  if (text) statusKept.set(key, { text, at: Date.now() });
  return text;
}
async function rainStatusNow(place, lang = 'hi-IN') {
  try {
    const r = await Promise.race([
      ask({ farmerId: 'line', text: lang === 'en-IN' ? 'will it rain today or tomorrow?' : 'aaj aur kal baarish hogi?', lang, place, quick: true, quiet: true }),
      new Promise((res) => setTimeout(() => res(null), 2500)),
    ]);
    return forPhone(String(r?.speech?.text ?? '').replace(/^Kisan(?: bhai)?,\s*/i, ''));
  } catch { return ''; }
}

// The hello is a ready-made voice and plays at once. A new caller hears who this is; a caller who rang before is
// greeted by name if they gave one (that voice is made when the name is first heard), or welcomed back.
export const HELLO = 'Namaste ji! Main Meghnaad hoon, aapka kheti ka saathi.';
export const HELLO_BACK = 'Namaste ji! Aapki aawaaz phir se sunkar achha laga.';
export const helloFor = (name) => (name ? `Namaste ${name} ji! Meghnaad bol raha hoon.` : HELLO_BACK);
// English versions: for English callers, and the source for every other language (English translates cleanly; Hindi
// in Roman letters does not: "aaj" once came back as "midday").
export const HELLO_EN = 'Namaste! I am Meghnaad, your farming friend.';
export const HELLO_BACK_EN = 'Namaste! It is good to hear your voice again.';
export const helloForEn = (name) => (name ? `Namaste ${name}! Meghnaad speaking.` : HELLO_BACK_EN);
/**
 * The opening after the hello: the rain at the caller's place, then what can be asked (a new caller) or what they
 * asked last time (a caller who rang before).
 */
export async function welcomeBody(place, { returning = false, last = null, lastEn = null, lang = null } = {}) {
  // In English (for an English caller, and to translate for a Tamil or Kannada one).
  if (lang === 'en-IN') {
    const [status, alert] = await Promise.all([rainStatus(place, 'en-IN'), weatherAlert(place, 'en')]);
    const next = !returning ? 'Ask anything about farming, animals, weather, schemes or the mandi, in your own language too. If you are somewhere else, just tell me your village or district.'
      : last === 'rain_report' ? 'Last time you told me about the rain at your place. Thank you!'
      : lastEn ? `Last time you asked about ${lastEn}; if it still troubles you, tell me.` : 'Ask me anything, whenever you are ready.';
    return `${status} ${alert} ${next}`.replace(/\s+/g, ' ').trim();
  }
  // The briefing a caller just listens to: the rain, anything in the next three days to act on, and a word about last time.
  const [status, alert] = await Promise.all([rainStatus(place), weatherAlert(place, 'hi')]);
  const next = !returning ? 'Kheti, pashu, mausam, yojana ya mandi, kuch bhi poochhiye, apni bhasha mein bhi. Aap kahin aur hain to apna gaon ya jila boliye.'
    : last === 'rain_report' ? 'Pichhli baar aapne baarish ki khabar di thi, shukriya!'
    : last ? `Pichhli baar aapne ${last} poocha tha; agar ab bhi dikkat ho to bataiye.` : 'Jab chahein, kuch bhi poochhiye.';
  return `${status} ${alert} ${next}`.replace(/\s+/g, ' ').trim();
}

/**
 * One thing in the next three days worth acting on (heavy rain, strong wind, heat, frost), said in the greeting without
 * being asked; '' when the days are ordinary or the forecast is slow.
 */
export async function weatherAlert(place, lang = 'hi') {
  if (!place?.lat) return '';
  try {
    const fc = await Promise.race([forecast(place.lat, place.lon), new Promise((r) => setTimeout(() => r(null), 2500))]);
    const d = fc?.daily;
    if (!d?.time) return '';
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const i0 = Math.max(0, d.time.indexOf(today));
    const en = lang === 'en';
    for (let k = 0; k < 3; k += 1) {
      const day = en ? ['today', 'tomorrow', 'the day after tomorrow'][k] : ['Aaj', 'Kal', 'Parso'][k];
      const rain = d.precipitation_sum?.[i0 + k], wind = d.wind_speed_10m_max?.[i0 + k], hot = d.temperature_2m_max?.[i0 + k], cold = d.temperature_2m_min?.[i0 + k];
      if (rain >= 20) return en ? `Heavy rain is likely ${day}, about ${Math.round(rain)} mm: finish any fertiliser or spray before it.` : `${day} tez baarish ho sakti hai, lagbhag ${Math.round(rain)} mm: khaad ya spray usse pehle kar lijiye.`;
      if (wind >= 30) return en ? `Strong wind ${day}, up to ${Math.round(wind)} km/h: do not spray that day.` : `${day} tez hawa chalegi, ${Math.round(wind)} km/h tak: us din spray mat kijiye.`;
      if (hot >= 40) return en ? `Very hot ${day}, ${Math.round(hot)} degrees: keep field work out of the afternoon and give the animals water.` : `${day} bahut garmi hogi, ${Math.round(hot)} degree: dopahar mein khet ka kaam kam rakhiye aur pashuon ko paani dijiye.`;
      if (cold <= 4) return en ? `Frost is possible ${day} night: a light irrigation protects the crop.` : `${day} raat paala pad sakta hai: halki sinchai se fasal bachaiye.`;
    }
    return '';
  } catch { return ''; }
}

/**
 * Every minute: call-backs that are due (asked for, or promised after the Megh Sabha said wait) are placed through
 * Exotel; without call credentials, sent as an SMS by the bridge phone; else marked as not sent.
 */
export function startReminders(everyMs = 60e3) {
  const tick = async () => {
    for (const r of dueReminders()) {
      markReminder(r.id, 'calling');
      const place = lineCaller(r.num, null)?.entry.place ?? await defaultPlace();
      const status = await rainStatus(place).catch(() => '');
      const text = r.why === 'sabha_wait'
        ? `Namaste! Meghnaad bol raha hoon. Maine kaha tha ki aaj phir call karunga${r.what ? `, ${r.what} ke liye` : ''}. ${status} Buvai ke baare mein poochhiye, main Megh Sabha se phir poochh lunga.`
        : `Namaste! Meghnaad bol raha hoon. Aapne yaad dilane ko kaha tha${r.what ? `: ${r.what}` : ''}. ${status} Kuch poochhna ho to boliye.`;
      if (dialReady()) { const out = await callFarmer(r.num, { text }); markReminder(r.id, out.ok ? 'called' : 'failed', out.error ?? null); }
      else markReminder(r.id, smsSummary(r.num, [text]) ? 'sms' : 'not_sent', 'no Exotel API keys and no bridge phone');
    }
  };
  return setInterval(() => tick().catch((e) => console.error('reminders:', e.message)), everyMs).unref();
}
/** The opening of a call: who this is, the rain at the caller's place, and that anything can be asked. */
export const welcome = async (place) => `${HELLO} ${await welcomeBody(place)}`;

/** greet: the waiting answer (if any), then the menu, on the caller's village. */
export function greet(p = {}, hookBase = null) {
  return once('greet', p, async () => {
    stats.calls += 1;
    const caller = lineCaller(fromOf(p), await defaultPlace());
    const village = caller?.entry.place?.village ?? 'Chital';
    const ans = caller ? takeAnswer(caller.num) : null;
    const open = `${await welcome(caller?.entry.place)} Ya button dabaiye: ek, halki baarish. Do, tez. Teen, moosladhaar.`;
    return spoken(ans ? `${LINE.answerFirst(forPhone(ans))} ${open}` : open || LINE.menu(village), hookBase);
  });
}

/** key (sync Passthru after Gather): 200 = a key was pressed and handled, 302 = no key, take the voice branch. */
export async function pressed(p = {}, hookBase = null) {
  const digit = String(p.digits ?? '').replace(/\D/g, '').slice(0, 1);
  if (!['1', '2', '3'].includes(digit)) return { status: 302 };
  const caller = lineCaller(fromOf(p), await defaultPlace());
  if (!caller) return { status: 302 };
  const out = lineKey(caller.num, digit);
  if (!out) return { status: 302 };
  stats.keys += 1;
  afterKey.set(sidOf(p), { text: out.text, at: Date.now() });
  if (afterKey.size > 500) afterKey.delete(afterKey.keys().next().value);
  spoken(out.text, hookBase).catch(() => {});      // start the voice now; `say` asks for it a moment later
  return { status: 200, action: out.action };
}

/** say: what the key press did. */
export const said = (p = {}, hookBase = null) => spoken(afterKey.get(sidOf(p))?.text ?? LINE.thanks, hookBase);

export const callBackReady = () => ['EXOTEL_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_CALLER_ID', 'EXOTEL_ANSWER_APP']
  .every((k) => Boolean(process.env[k]));

/** speak: the prompt before the Voicemail applet's beep. */
export const speakPrompt = (_p = {}, hookBase = null) =>
  spoken(process.env.LINE_VOICE === 'message' ? LINE.speak(callBackReady()) : LINE.live, hookBase);

/** answer (the call-back flow): the waiting answer for whichever leg of the call is the farmer. */
export function answerCall(p = {}, hookBase = null) {
  return once('answer', p, async () => {
    for (const n of [p.CallTo, p.To, p.CallFrom, p.From]) {
      const num = cleanNumber(n);
      const ans = num ? takeAnswer(num) : null;
      if (ans) return spoken(ans, hookBase);
    }
    return spoken(LINE.noAnswer, hookBase);
  });
}

// ---------- spoken messages ----------
const RECORDING_HOSTS = /(^|\.)(amazonaws\.com|exotel\.com|exotel\.in)$/i;
const EXOTEL_HOSTS = /(^|\.)exotel\.(com|in)$/i;
const api = () => `https://${process.env.EXOTEL_SUBDOMAIN || 'api.exotel.com'}/v1/Accounts/${process.env.EXOTEL_SID}`;
const basic = () => `Basic ${Buffer.from(`${process.env.EXOTEL_API_KEY}:${process.env.EXOTEL_API_TOKEN}`).toString('base64')}`;
const haveKeys = () => Boolean(process.env.EXOTEL_SID && process.env.EXOTEL_API_KEY && process.env.EXOTEL_API_TOKEN);

/** One try at the recording: { audio, mime }, or null while Exotel hasn't got it yet. Only Exotel's own hosts. */
export async function fetchRecording(url, callSid) {
  let link = url;
  if (!link && haveKeys() && callSid) {
    const r = await fetch(`${api()}/Calls/${encodeURIComponent(callSid)}.json`, { headers: { authorization: basic() }, signal: AbortSignal.timeout(15_000) });
    link = r.ok ? (await r.json().catch(() => ({})))?.Call?.RecordingUrl : null;
  }
  if (!link) return null;
  const u = new URL(link);
  if (u.protocol !== 'https:' || !RECORDING_HOSTS.test(u.hostname)) throw new Error('recording not on an Exotel host');
  const headers = EXOTEL_HOSTS.test(u.hostname) && haveKeys() ? { authorization: basic() } : {};
  const res = await fetch(u, { headers, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) return null;
  const audio = Buffer.from(await res.arrayBuffer());
  if (audio.length > 8e6) throw new Error('recording too long');
  return audio.length > 800 ? { audio, mime: res.headers.get('content-type') || 'audio/mpeg' } : null;
}

// ---------- MEGHNAAD calls the farmer (a rain alert, then a live conversation) ----------
const alerts = new Map();        // number -> { text, at }: spoken first when the farmer picks up
export const dialReady = () => ['EXOTEL_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_CALLER_ID'].every((k) => Boolean(process.env[k]));

/** The alert for a place: tomorrow's rain, and what it means for sowing today. */
export async function alertText(place) {
  const status = await rainStatus(place);
  const wet = /baarish (?:ho sakti|hogi|ki sambhavna|aa sakti)|mm|tez|halki baarish/i.test(status) && !/ummeed nahi/i.test(status);
  const advice = wet ? 'Aaj buvai mat kijiye; baarish ke baad mitti dekhkar boiye. Khule mein rakha anaaj dhak dijiye.'
    : 'Buvai se pehle mitti ki nami dekh lijiye, aur sinchai ka sahi samay main bata sakta hoon.';
  return `Namaste, Meghnaad bol raha hoon, aapke mausam ka saathi. ${status} ${advice} Kuch poochhna ho to abhi boliye.`.replace(/\s+/g, ' ').trim();
}

/** Asks Exotel to dial a farmer into the live call flow; the alert is spoken first when they pick up. */
// The village check (phone.js) calls neighbours through this.
setTimeout(() => setDialer((to, opts) => callFarmer(to, opts)), 0);
export async function callFarmer(to, { text = null } = {}) {
  const num = cleanNumber(to);
  if (!num || num.length !== 10) return { ok: false, status: 400, error: 'give a 10-digit Indian mobile number' };
  if (!dialReady()) return { ok: false, status: 501, error: 'set EXOTEL_SID, EXOTEL_API_KEY, EXOTEL_API_TOKEN and EXOTEL_CALLER_ID' };
  const caller = lineCaller(num, await defaultPlace());
  const say = text ? forPhone(String(text).slice(0, 400)) : await alertText(caller?.entry.place);
  alerts.set(num, { text: say, at: Date.now() });
  const app = process.env.EXOTEL_CALL_APP || process.env.EXOTEL_ANSWER_APP;
  if (!app) return { ok: false, status: 501, error: 'set EXOTEL_CALL_APP (the live flow\'s app id)' };
  const body = new URLSearchParams({ From: `0${num}`, CallerId: process.env.EXOTEL_CALLER_ID,
    Url: `http://my.exotel.com/${process.env.EXOTEL_SID}/exoml/start_voice/${app}`, CallType: 'trans', TimeLimit: '1800' });   // 30 minutes, as an incoming call
  const res = await fetch(`${api()}/Calls/connect.json`, { method: 'POST', body, signal: AbortSignal.timeout(15_000),
    headers: { authorization: basic(), 'content-type': 'application/x-www-form-urlencoded' } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { alerts.delete(num); return { ok: false, status: 502, error: j?.RestException?.Message ?? `Exotel HTTP ${res.status}` }; }
  stats.dialled = (stats.dialled ?? 0) + 1;
  return { ok: true, status: 200, said: say };
}

/** The alert waiting for whichever of these numbers is the farmer (used once, within 10 minutes). */
export function takeAlert(...numbers) {
  for (const n of numbers) {
    const num = cleanNumber(n);
    const a = num ? alerts.get(num) : null;
    if (a) { alerts.delete(num); if (Date.now() - a.at < 10 * 60e3) return { num, text: a.text }; }
  }
  return null;
}

async function callBack(num) {
  const sid = process.env.EXOTEL_SID;
  const body = new URLSearchParams({ From: num.length === 10 ? `0${num}` : num, CallerId: process.env.EXOTEL_CALLER_ID,
    Url: `http://my.exotel.com/${sid}/exoml/start_voice/${process.env.EXOTEL_ANSWER_APP}`, CallType: 'trans' });
  const res = await fetch(`${api()}/Calls/connect.json`, { method: 'POST', body, signal: AbortSignal.timeout(15_000),
    headers: { authorization: basic(), 'content-type': 'application/x-www-form-urlencoded' } });
  if (!res.ok) throw new Error(`Exotel call back: HTTP ${res.status}`);
  stats.callBacks += 1;
}

const heardCalls = new Set();    // each recording is heard once, whether Passthru or the callback tells us first
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * voice: a spoken message was left. Returns at once; the recording is heard when Exotel has it. Resolves `done`
 * (for tests) with what was heard and answered.
 */
export function voiceMessage(p = {}) {
  const callSid = sidOf(p);
  const url = p.RecordingUrl ? String(p.RecordingUrl) : null;
  if (!callSid || heardCalls.has(callSid)) return { ok: true, queued: false };
  if (!url && !haveKeys()) return { ok: true, queued: false, why: 'no RecordingUrl, and no Exotel API keys to look it up' };
  heardCalls.add(callSid);
  if (heardCalls.size > 2000) heardCalls.delete(heardCalls.values().next().value);
  stats.messages += 1;
  const done = (async () => {
    const caller = lineCaller(fromOf(p), await defaultPlace());
    if (!caller) return { ok: false, why: 'no caller number' };
    let got = null;
    for (let i = 0; i < tries && !got; i += 1) {
      try { got = await fetchAudio(url, callSid); } catch (e) { return { ok: false, why: e.message }; }
      if (!got) await sleep(retryMs);
    }
    let transcript = '';
    if (got) { try { transcript = String((await hear(got.audio, got.mime)).transcript ?? '').trim(); } catch { transcript = ''; } }
    const out = transcript ? await lineText(caller.num, transcript) : null;
    const text = out?.text ?? LINE.notHeard;
    if (out) stats.heard += 1; else stats.notHeard += 1;
    waiting.set(caller.num, { text, at: Date.now() });
    // The stage shows what a keypad phone said and what it got back (never the number; never a cry for help).
    if (out && out.intent !== 'safety') {
      broadcast('call', { phase: 'answer', heard: transcript.slice(0, 200), answer: forPhone(text).slice(0, 300), village: caller.entry.place?.village ?? null, at: new Date().toISOString() });
    }
    if (callBackReady()) { try { await callBack(caller.num); } catch (e) { console.error(e.message); } }
    return { ok: true, heard: transcript, answer: text, intent: out?.intent ?? null };
  })().catch((e) => { console.error('voice message:', e.message); return { ok: false, why: e.message }; });
  return { ok: true, queued: true, done };
}

/** Counts only, no numbers. */
export const lineStatus = () => ({ enabled: lineEnabled(), voice: sarvamEnabled(), callBack: callBackReady(),
  waitingAnswers: waiting.size, ...stats });

/** Makes the fixed lines' voices once at start, so the first caller doesn't wait for them. */
export async function warmLine() {
  if (!lineEnabled() || !sarvamEnabled()) return;
  const p = await defaultPlace();
  const { LIVE_LINES, TOPIC_FILLERS } = await import('./linestream.js');
  const live = [...Object.values(LIVE_LINES), ...TOPIC_FILLERS];
  // Small talk is answered from these lines: made once now, so a "kaise ho" is answered at once.
  for (const [text, context] of [['namaste', null], ['namaste', { intent: 'greet' }], ['kaise ho', null], ['main badhiya hoon', { intent: 'greet', subtype: 'how' }],
    ['Meghnaad?', null], ['meri baat suno', null], ['kaun ho', null], ['haan', null], ['ruko ek minute', null], ['ek chutkula sunao', null],
    ['sab barbaad ho gaya', null], ['tum insaan ho ya machine', null], ['khet mein saanp dikha', null], ['mera jila badal do', null],
    // the safety answers: ready before anyone needs them
    ['mujhe marna hai', null], ['bachche ne keetnashak pee liya', null], ['saanp ne kaat liya', null]]) {
    try { const r = await ask({ farmerId: 'line', text, lang: 'hi-IN', place: p, context, quick: true, quiet: true }); if (r.speech?.text) live.push(r.speech.text); } catch { /* skip */ }
  }
  live.push(PHONE_SAY.hi.done, PHONE_SAY.hi.whichCrop, HELLO, HELLO_BACK);
  await rainStatus(p).catch(() => '');           // the greeting's rain line for the default village, ready for the first caller
  for (const t of [LINE.menu(p?.village ?? 'Chital'), LINE.live, LINE.speak(callBackReady()), LINE.thanks, LINE.notHeard, LINE.noAnswer, ...live]) {
    try { await textToSpeech(forPhone(t), { lang: 'hi-IN', ...WAV }); } catch { /* the line falls back to text */ }
  }
  // The fillers in each other phone language (Tamil, Kannada...): a first-time caller in one hears them at once too.
  const { OTHER_PHONE_LANGS, EN_LINES } = await import('./linestream.js');
  for (const lang of ['en-IN', ...OTHER_PHONE_LANGS]) {
    for (const key of ['hmm', 'longer', 'more', 'again']) {
      try { await textToSpeech(forPhone(lang === 'en-IN' ? EN_LINES[key] : await translate(EN_LINES[key], { source: 'en-IN', target: lang })), { lang, ...WAV }); } catch { /* made when first needed */ }
    }
  }
}

/** For tests. */
export function setLineForTest({ fetch: f, stt, retry, maxTries, speakWait } = {}) {
  if (f) fetchAudio = f;
  if (stt) hear = stt;
  if (retry != null) retryMs = retry;
  if (maxTries != null) tries = maxTries;
  if (speakWait != null) speakWaitMs = speakWait;
}
export function resetLine() {
  alerts.clear();
  memo.clear(); afterKey.clear(); waiting.clear(); heardCalls.clear(); lines.clear(); statusKept.clear();
  for (const k of Object.keys(stats)) stats[k] = k === 'live' ? { calls: 0, heard: 0, notHeard: 0, keys: 0 } : 0;
}
