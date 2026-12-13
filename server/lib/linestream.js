// A live phone conversation (Exotel's Voicebot applet, docs/PHONE-LINE.md): the caller speaks on any phone, even a
// keypad one, and MEGHNAAD answers on the same call. Exotel opens a WebSocket to /api/phone/exotel/<key>/stream and
// sends the caller's audio as 16-bit mono PCM (8 kHz unless it says otherwise) in base64 "media" events; the answer
// goes back the same way, in Sarvam's voice.
// Turn-taking: a pause of about 0.8 s after speech ends the caller's turn. Speech while MEGHNAAD is still thinking is
// kept and answered next; speech while it talks stops it (barge-in, Exotel's "clear"). Keys 1, 2 and 3 are always a
// rain report. Nothing is recorded: each turn's audio goes to Sarvam's speech-to-text and is dropped.
import { WebSocketServer } from 'ws';
import { hookKeyOk, lineEnabled, forPhone, lineDefaultPlace, noteLive, welcomeBody, helloFor, helloForEn, HELLO, HELLO_EN, takeAlert } from './exotel.js';
import { lineCaller, lineKey, lineText, phoneFarmerId, smsSummary } from './phone.js';
import { recall, seen, rememberLang } from './memory.js';
import { remindersFor, labelFor } from './reminders.js';
import { classify, askedLanguage } from './ask.js';
import { LANG_NAMES } from './lang.js';
import { speechToText, textToSpeech, translate } from './sarvam.js';
import { broadcast } from './events.js';

const PATH = /^\/api\/phone\/exotel\/([^/?#]+)\/stream(?:[?#].*)?$/;
export const LIVE_LINES = {
  hello: 'Haan ji, boliye. Main sun raha hoon.',
  hmm: 'Hmm, achha.',
  longer: 'Bas ek pal aur.',
  sabha: 'Faisla hai, Megh Sabha se poochh raha hoon. Ek pal.',
  again: 'Maaf kijiye, samajh nahi aaya. Phir se thoda dheere boliye.',
  more: 'Aur kuch poochhna ho to boliye.',
  network: 'Maaf kijiye, line par network ki dikkat aa gayi. Ek baar phir boliye.',
  idle: 'Main yahin hoon. Jab chahein, boliye.',
  idleBye: 'Theek hai, abhi ke liye namaste. Kabhi bhi call kijiye, main yahin milunga.',
  lastMinute: 'Call ka samay poora hone wala hai. Aap phir se call karke baat jaari rakh sakte hain.',
};
// The same lines in English: what an English caller hears, and what is translated for a Tamil or Kannada caller (English
// translates cleanly; Hindi in Roman letters does not: "aaj" once came back as "midday").
export const EN_LINES = {
  hello: 'Yes, go ahead. I am listening.',
  hmm: 'Hmm, okay.',
  longer: 'Just a moment more.',
  sabha: 'Let me ask the Megh Sabha. One moment.',
  again: 'Sorry, I did not catch that. Please say it again, a little slowly.',
  more: 'Anything else, just ask.',
  network: 'Sorry, the line had a network problem. Please say that again.',
  idle: 'I am still here. Speak whenever you are ready.',
  idleBye: 'All right, goodbye for now. Call any time, I will be here.',
  lastMinute: 'This call is about to reach its time limit. You can call again and carry on.',
};
// Only slow answers get a filler, chosen once the sentence is understood: the AI farm advisor (about 6-8 s), the AI
// reading of an unclear sentence, and the Megh Sabha (only for a clear sowing question). Greetings, weather, rain
// reports and place changes answer at once and never hear one.
const SLOW = new Set(['unknown', 'handoff', 'decision']);
const TOPICS = [
  // Whole words where Hindi has a look-alike: "ho gaya" / "ho gai" (went) is not a cow, "bijli" is not seed.
  [/\b(?:bhains\w*|bhens\w*|bhais\w*|gaay|gaaye|gaai|gau|cow|bakri\w*|bail|murgi\w*|pashu\w*|janwar\w*|bachhda|bachhia|bachda|bachhde|doodh|dudh|buffalo|goat|milk)\b/, 'pashu ke baare mein', 'your animals'],
  [/\b(?:tractor|tracter|pump|motor|machine|mashin|thresher|sprayer)\w*/, 'machine ke baare mein', 'the machine'],
  [/\b(rog|keeda|keede|kida|kide|peela|peeli|pili|daag|murjha|sukh rah|illi|sundi|pest|insect|disease)\w*/, 'fasal ki bimari ke baare mein', 'the crop trouble'],
  [/\b(yojana|samman|pm kisan|bima|loan|karz|karza|subsidy|scheme)\w*/, 'yojana ke baare mein', 'the scheme'],
  [/\b(mandi|bhav|daam|keemat|price)\b/, 'mandi ke baare mein', 'the mandi'],
  [/\b(?:khaa?d|urea|dap|beej\w*|bij|bijai|seed\w*|sinchai|paani|fertili[sz]er|irrigat\w*)\b/, 'kheti ke baare mein', 'farming'],
];
/** The topic fillers, so their voices can be made at start. */
export const TOPIC_FILLERS = TOPICS.map(([, t]) => `Achha, ${t} dekh raha hoon.`);
const topicEn = (t) => TOPICS.find(([re]) => re.test(String(t).toLowerCase()))?.[2] ?? null;
// The caller steering the call itself: say it again, slower, louder, in English or Hindi.
const REPEAT = /\b(phir se (?:bolo|boliye|batao|bataiye|bolna)|fir se (?:bolo|boliye|batao)|dobara (?:bolo|boliye|batao|bataiye)|ek baar aur|repeat|kya bola|kya kaha|samajh nahi aaya|samjha nahi|nahi samjha|samjhe nahi|sunai nahi (?:diya|de raha|di|aaya)|say (?:that )?again|pardon|didn'?t (?:get|catch|understand))\b/;
const SLOWER = /\b(dheere|dhire|dheeme|aaram se|slow(?:ly)?|slower)\b/;
const LOUDER = /\b(zor se|jor se|louder|awaaz badhao|aawaz badhao|awaz badhao|tez bolo|speak up)\b/;
const TO_ENGLISH = /\b(english mein|english me|in english|speak english|speak in english|angrezi mein|angrezi me|english (?:boliye|bolo|bolna|please|plz)|(?:don'?t|do not|cannot|can'?t) (?:understand|speak|know) hindi|hindi (?:nahi|nahin) (?:aati|samajh\w*))\b/;
const TO_HINDI = /\b(hindi mein|hindi me|in hindi|speak hindi|hindi bolo|hindi boliye|hindi please)\b/;
// "...but in English, because I didn't understand": the last answer is wanted again, in the new language.
const AGAIN_IN = /\b(understand|understood|samajh|say (?:it|that|what)|repeat|again|phir se|dobara|what you said|kya bola|kya kaha)\b/;
// English needs English words: a bare "Sasaram Rohtas Bihar" has no Hindi words, but it is not English either.
const ENGLISH_WORDS = /\b(the|is|are|was|what|when|where|how|will|would|should|can|could|do|does|did|my|me|i|you|your|it|of|to|and|please|tell|rain|weather|today|tomorrow|crop|farm|want|need|have|has|there|this|that|which|why|who)\b/;
const HINDI_WORDS = /\b(hai|hain|kya|mein|nahi|karo|karun|baarish|barish|kal|hogi|mera|meri|aap|ji|haan|kaise|kab|ko|ka|ki|se)\b/;
// The other Indian languages Sarvam hears, translates and speaks: a caller in one of them is answered in it, as the app
// answers (ask() translates both ways); MEGHNAAD's own fixed lines are translated once and kept on disk.
const OTHER_LANG = new Set(['gu-IN', 'mr-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'od-IN']);
export const OTHER_PHONE_LANGS = [...OTHER_LANG];
// What a returning caller asked last time, by the kind of question (when the words name no topic).
const INTENT_TOPIC = { forecast: 'mausam ke baare mein', past_rain: 'baarish ke baare mein', no_rain: 'baarish ke baare mein', decision: 'buvai ke baare mein',
  crop_info: 'fasal ke baare mein', event: 'fasal ke nuksaan ke baare mein', answer: 'kheti ke baare mein', handoff: 'kheti ke baare mein' };
const INTENT_TOPIC_EN = { forecast: 'the weather', past_rain: 'the rain', no_rain: 'the rain', decision: 'sowing', crop_info: 'your crop',
  event: 'crop damage', answer: 'farming', handoff: 'farming' };
/** Heard words that are mostly MEGHNAAD's own last lines (3+ words, three quarters the same): its echo. */
const tokens = (s) => String(s ?? '').toLowerCase().replace(/[^a-z\u0900-\u0d7f\s]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
export function isEcho(heard, said) {
  const w = tokens(heard);
  if (w.length < 3) return false;
  const own = new Set(tokens(said.join(' ')));
  return w.filter((x) => own.has(x)).length / w.length >= 0.75;
}
export const topicOf = (t) => TOPICS.find(([re]) => re.test(String(t).toLowerCase()))?.[1] ?? null;
// Small talk is answered as it is, without "anything else?" tacked on.
const CHAT = new Set(['greet', 'about', 'done', 'prompt', 'safety', 'set_place', 'clarify', 'off_topic', 'set_lang', 'remind']);

// The private call log: what speech-to-text heard and how each turn was understood (GET .../turns with the hook key).
// Kept in memory only, the last 50 turns; never shown on the stage, and a cry for help is never kept.
const turnsLog = [];
export const lineTurns = () => turnsLog.slice().reverse();
function logTurn(entry) {
  turnsLog.push(entry);
  if (turnsLog.length > 50) turnsLog.shift();
}
const SAY = LIVE_LINES;

// Roman Hinglish ("translit"): the word rules were built and tested on it; Devanagari would miss many of them.
let hear = (wav) => speechToText(wav, { lang: 'unknown', mode: 'translit', mime: 'audio/wav' });
// The same words again in their own script, once the language is known (Tamil in Tamil letters, for translation).
let hearIn = (wav, lang) => speechToText(wav, { lang, mode: 'transcribe', mime: 'audio/wav' });
// ...or straight into English for the rules: one step instead of writing it down and then translating it.
let hearEn = (wav, lang) => speechToText(wav, { lang, mode: 'translate', mime: 'audio/wav' });
/** The second listen once the language is known: Gujarati in its own letters (the rules read it), the others in English. */
async function secondListen(wav, lang) {
  const words = (r) => String(r?.transcript ?? '').trim() || null;
  if (lang !== 'gu-IN') { try { return { english: words(await hearEn(wav, lang)), native: null }; } catch (e) { console.error('line hear (english):', e.message); } }
  return { native: words(await hearIn(wav, lang)), english: null };
}
let tr = (text, target, source = 'hi-IN') => translate(text, { source, target });
let voice = (text, rate, lang = null, pace = 1) => textToSpeech(text, { lang: lang ?? (/[઀-૿]/.test(text) ? 'gu-IN' : 'hi-IN'), codec: 'wav', rate, ...(pace !== 1 ? { pace } : {}) });
let paceMs = 180;                 // a 200 ms chunk every 180 ms: a little ahead of the caller's ear
let fillerMs = 1000, longerMs = 7000;
let slowForTest = 0;              // tests: makes every answer take this long, as the AI advisor does
// Quiet is fine (a farmer thinks, or does something else): after a minute, one gentle "main yahin hoon"; two more
// minutes of quiet, a goodbye. Never a string of "are you there?".
let idleMs = 60000, idleByeMs = 180000;
// A voice this much quieter than the caller's own is someone talking nearby (a busy hall), not the caller.
const BACKGROUND = Number(process.env.LINE_BACKGROUND) || 0.3;
// Once the caller's own loudness is known, a frame below this share of it is not their speech (a crowd, a TV).
const NEAR = Number(process.env.LINE_NEAR) || 0.4;
// A call may run 30 minutes (LINE_MAX_CALL_MIN); a minute before the end MEGHNAAD says so.
const MAX_CALL_MS = (Number(process.env.LINE_MAX_CALL_MIN) || 30) * 60e3;

/** 16-bit mono PCM in a WAV header, for speech-to-text. */
export function wavOf(pcm, rate = 8000) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/** The PCM inside a WAV file (its "data" chunk). */
export function pcmOf(wav) {
  let i = 12;
  while (i + 8 <= wav.length) {
    const id = wav.toString('ascii', i, i + 4);
    const n = wav.readUInt32LE(i + 4);
    if (id === 'data') return wav.subarray(i + 8, Math.min(wav.length, i + 8 + n));
    i += 8 + n + (n % 2);
  }
  return wav.subarray(44);
}

const rms = (frame) => {
  let s = 0;
  const n = frame.length >> 1;
  for (let i = 0; i < n; i += 1) { const v = frame.readInt16LE(i * 2); s += v * v; }
  return Math.sqrt(s / Math.max(1, n));
};

/** One call: listens all the time, answers each turn in order, until the caller hangs up. */
class Call {
  constructor(ws, { greet }) {
    this.ws = ws;
    this.greet = greet;
    this.sid = null;
    this.rate = 8000;
    this.caller = null;
    this.state = 'starting';      // starting | live | done
    this.pending = Buffer.alloc(0);
    this.utter = [];
    this.preroll = [];
    this.prerollLoud = [];         // which preroll frames were loud (barge-in counts them in a window)
    this.voiced = 0;
    this.silent = 0;
    this.loud = 0;
    this.floor = 300;
    this.botLevel = 0;             // how loud MEGHNAAD's own voice is going out (its echo is a share of it)
    this.playUntil = 0;            // when what was sent finishes playing at the caller's end
    this.recentSaid = [];          // MEGHNAAD's last lines: heard back word for word, they are its own echo
    this.speaking = false;
    this.lang = null;              // 'en-IN' once the caller speaks English; else Hindi (or Gujarati script)
    this.pace = 1;                 // 0.8 after "dheere bolo"
    this.last = null;              // the last answer, for "phir se bolo"
    this.gen = 0;                 // bumped by a barge-in: queued lines of the old answer are dropped
    this.queue = Promise.resolve();
    this.saying = 0;               // lines queued or playing
    this.waiting = [];             // what the caller said while MEGHNAAD was busy: answered together, once
    this.working = false;
    this.levels = [];              // loudness of the speech frames of the sentence being heard
    this.callerLevel = null;       // how loud the caller is (background voices are much quieter)
    this.maybeLang = null;         // another language heard once, not yet sure
    this.carry = null;             // a piece of a sentence held back until the rest comes
    this.lastQuery = null;         // the last real question (for "say it in English")
    this.lastActive = Date.now();  // the last speech, either side
    this.idleStage = 0;            // 1: asked if they are there; 2: said goodbye
    this.idler = setInterval(() => this.idleCheck(), 1000);
    this.ready = Promise.resolve();
    this.timer = setTimeout(() => this.end(), MAX_CALL_MS);
    this.warnTimer = setTimeout(() => { if (this.state === 'live') this.line('lastMinute').then((t) => this.say(t)); }, Math.max(0, MAX_CALL_MS - 60e3));
    this.saidMore = false;         // "aur kuch poochhna ho to boliye" once a call, not after every answer
    this.answers = [];             // the advice given, for the SMS after the call
  }

  frameBytes() { return (this.rate / 50) * 2; }            // 20 ms

  send(obj) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }

  /** Speaks a line: Sarvam's WAV, sent as 200 ms chunks (multiples of 320 bytes, as Exotel asks). */
  say(text, lang = this.lang) {
    const t = forPhone(text);
    if (t) { this.recentSaid.push(t); if (this.recentSaid.length > 4) this.recentSaid.shift(); }
    const gen = this.gen;
    const pace = this.pace;
    // The voice is made now, while anything before it still plays: no gap between the hello and the welcome, or a
    // filler and the answer. A network blip gets one more try.
    const made = t ? voice(t, this.rate, lang, pace).catch(() => new Promise((r) => setTimeout(r, 300)).then(() => voice(t, this.rate, lang, pace))) : null;
    made?.catch(() => {});
    this.saying += 1;
    this.queue = this.queue.then(async () => {
      try {
        if (!t || this.state === 'done' || gen !== this.gen) return;
        let pcm;
        try { pcm = pcmOf((await made).audio); } catch (e) { console.error('line voice:', e.message); return; }
        if (gen !== this.gen) return;
        const chunk = (this.rate / 5) * 2;                    // 200 ms
        this.speaking = true;
        for (let i = 0; i < pcm.length && this.state !== 'done' && gen === this.gen; i += chunk) {
          let part = pcm.subarray(i, i + chunk);
          if (part.length % 320) part = Buffer.concat([part, Buffer.alloc(320 - (part.length % 320))]);
          this.send({ event: 'media', stream_sid: this.sid, media: { payload: part.toString('base64') } });
          this.botLevel = rms(part);
          this.playUntil = Math.max(this.playUntil, Date.now()) + 200;     // each chunk is 200 ms of sound
          await new Promise((r) => setTimeout(r, paceMs));
        }
        // The last chunks are still playing at the caller's end for about the time they were sent ahead.
        // Chunks go out a little ahead of real time, so a long answer is still playing for a second or more after the last
        // one is sent: MEGHNAAD keeps listening as a speaker (louder bar) until the caller has heard it all.
        await new Promise((r) => setTimeout(r, paceMs >= 100 ? Math.max(0, this.playUntil + 300 - Date.now()) : Math.min(600, paceMs * 3)));
        this.botLevel = 0;
        this.speaking = false;
      } finally {
        this.saying -= 1;
        this.lastActive = Date.now();
      }
    });
    return this.queue;
  }

  /** English, in the caller's language: as it is for an English caller, translated once (and kept) for a Tamil one. */
  async fromEn(en) {
    if (!OTHER_LANG.has(this.lang) || !en) return en;
    try { return (await tr(en, this.lang, 'en-IN')) || en; } catch { return en; }
  }

  /** A line said in Hindi or English, in the caller's language. */
  speakIn(hi, en) { return this.lang === 'en-IN' || OTHER_LANG.has(this.lang) ? this.fromEn(en) : Promise.resolve(hi); }

  /** One of the fixed lines (EN_LINES / SAY), in the caller's language. */
  line(key) { return this.speakIn(SAY[key], EN_LINES[key]); }

  /** An answer for a caller in another language: already in their script, or (a fixed line) translated. */
  async answerInLang(text) {
    if (!OTHER_LANG.has(this.lang) || /[^\x00-\x7F₹‘’“”…–—]/.test(text)) return text;
    if (!HINDI_WORDS.test(text.toLowerCase())) return this.fromEn(text);
    try { return (await tr(text, this.lang, 'hi-IN')) || text; } catch { return text; }
  }

  /** An answer voiced in two parts at once when it is long, so the first sentence starts while the rest is made. */
  sayAnswer(text) {
    const parts = String(text).split(/(?<=[.!?।])\s+/);
    if (parts.length < 2 || text.length < 120) return this.say(text);
    this.say(parts[0]);
    return this.say(parts.slice(1).join(' '));
  }

  /** The hello for this caller's next call (by name, in their language), made now so that call opens at once. */
  warmHello() {
    if (!this.caller) return;
    const name = recall(phoneFarmerId(this.caller.num)).name;
    const lang = this.lang === 'en-IN' || OTHER_LANG.has(this.lang) ? this.lang : 'hi-IN';
    this.speakIn(helloFor(name), helloForEn(name)).then((t) => voice(forPhone(t), this.rate, lang, 1)).catch(() => {});
  }

  /** The caller talked over MEGHNAAD: stop what is playing and drop what was queued. */
  bargeIn() {
    this.gen += 1;
    this.speaking = false;
    this.playUntil = Date.now();
    this.botLevel = 0;
    this.send({ event: 'clear', stream_sid: this.sid });
  }

  async start(msg) {
    const s = msg.start ?? msg;
    this.sid = msg.stream_sid ?? s.stream_sid ?? s.streamSid ?? msg.streamSid ?? null;
    this.rate = Number(s.media_format?.sample_rate ?? s.mediaFormat?.sampleRate) || 8000;
    // A call MEGHNAAD placed (callFarmer): the farmer is whichever leg has an alert waiting, and hears it first.
    const alert = takeAlert(s.from, s.to, s.From, s.To, s.custom_parameters?.from);
    const from = alert?.num ?? s.from ?? s.From ?? s.caller ?? s.custom_parameters?.from ?? '';
    // Listening starts now; the caller's village is looked up meanwhile, and turns wait for it.
    this.state = 'live';
    this.ready = lineDefaultPlace().then((place) => { this.caller = lineCaller(from, place); });
    await this.ready;
    noteLive('calls');
    // The big screen (web #/call) follows the call: start, what was heard, the filler, the answer, the end. Never the number.
    broadcast('call', { phase: 'start', village: this.caller?.entry.place?.village ?? null, at: new Date().toISOString() });
    // ?greet=1: the call starts here, so open with the rain at the caller's place; else a prompt was just played.
    // The hello is a ready-made voice and plays at once; the rain line is made while it plays.
    if (alert) { this.last = alert.text; this.say(alert.text); broadcast('call', { phase: 'answer', heard: '(MEGHNAAD called the farmer)', answer: alert.text, village: this.caller?.entry.place?.village ?? null, at: new Date().toISOString() }); }
    else if (this.greet) {
      // A caller who rang before: by name, and what they asked last time (never a call for help: memory.js keeps none).
      const id = this.caller ? phoneFarmerId(this.caller.num) : null;
      const mem = id ? recall(id) : { name: null, turns: [] };
      const before = id ? seen(id) : null;
      const returning = Boolean(before && (mem.name || mem.turns.length));
      const lastTurn = mem.turns.filter((t) => !['greet', 'prompt', 'done', 'set_place', 'about', 'off_topic', 'clarify', 'remind', 'set_lang'].includes(t.intent)).at(-1);
      // A call-back still to come: the greeting says so (MEGHNAAD keeps track, the farmer doesn't have to).
      const promised = this.caller ? remindersFor(this.caller.num).sort((a, b) => a.at.localeCompare(b.at))[0] : null;
      const last = !lastTurn ? null : lastTurn.intent === 'rain_report' ? 'rain_report' : topicOf(lastTurn.said) ?? INTENT_TOPIC[lastTurn.intent] ?? null;
      const lastEn = !lastTurn ? null : topicEn(lastTurn.said) ?? INTENT_TOPIC_EN[lastTurn.intent] ?? null;
      // A caller who spoke English, Tamil or another language last time is greeted in it.
      if (mem.lang === 'en-IN' || OTHER_LANG.has(mem.lang)) this.lang = mem.lang;
      const english = this.lang === 'en-IN' || OTHER_LANG.has(this.lang);
      const promise = !promised ? '' : english ? `I will call you ${labelFor(promised, 'en')}${promised.what ? ` about ${promised.what}` : ''}, as promised.`
        : `Jaisa kaha tha, ${labelFor(promised)} main aapko${promised.what ? ` ${promised.what} ke liye` : ''} call karunga.`;
      const body = welcomeBody(this.caller?.entry.place, { returning, last, lastEn, lang: english ? 'en-IN' : null })
        .then((t) => `${t} ${promise}`.trim()).then((t) => (english ? this.fromEn(t) : t)).catch(() => 'Boliye, kya poochhna hai?');
      this.say(await this.speakIn(returning ? helloFor(mem.name) : HELLO, returning ? helloForEn(mem.name) : HELLO_EN));
      this.say(await body);
    }
    else this.say(SAY.hello);
  }

  /** Caller audio: 20 ms frames through a small voice detector; a pause ends the turn. */
  media(b64) {
    if (this.state !== 'live') return;
    this.pending = Buffer.concat([this.pending, Buffer.from(String(b64 ?? ''), 'base64')]);
    const fb = this.frameBytes();
    const min = Number(process.env.LINE_VAD_MIN) || 350;
    while (this.pending.length >= fb) {
      const f = this.pending.subarray(0, fb);
      this.pending = this.pending.subarray(fb);
      const level = rms(f);
      // While MEGHNAAD talks, only clear speech counts (a louder bar, held longer), so line noise doesn't cut it off.
      // ...and once the caller's own voice is known, a voice much quieter than it does not cut MEGHNAAD off either.
      // The noise floor follows the quietest recent level: it drops at once, and climbs 1% a frame, so a steady hum or
      // hiss (tractor, pump, wind) becomes the floor within about 2 s, while speech always dips back between words.
      this.floor = Math.max(30, Math.min(level, this.floor * 1.01));
      const near = this.callerLevel ? this.callerLevel * NEAR : 0;
      // Over MEGHNAAD's own voice (its echo comes back on a speakerphone), only speech clearly louder than that echo counts.
      const bar = this.speaking ? Math.max(min * 2, this.floor * 3, near * 1.25, this.botLevel * 0.6) : Math.max(min, this.floor * 2.5, near);
      const loud = level > bar;
      if (!this.utter.length) {
        // 600 ms kept before the start: over MEGHNAAD's voice the start is seen late, and "ruko" must not be cut off.
        this.preroll.push(f); this.prerollLoud.push(loud);
        if (this.preroll.length > 30) { this.preroll.shift(); this.prerollLoud.shift(); }
        this.loud = loud ? this.loud + 1 : 0;
        // A word has dips: over MEGHNAAD, 10 loud frames among the last 14 start a barge-in, not 10 in a row.
        const recent = this.speaking ? this.prerollLoud.slice(-14).filter(Boolean).length : 0;
        if (this.speaking ? loud && recent >= 10 : this.loud >= 3) {
          if (this.speaking) this.bargeIn();
          this.utter = [...this.preroll]; this.voiced = this.prerollLoud.filter(Boolean).length; this.silent = 0;
          this.preroll = []; this.prerollLoud = [];
        }
        continue;
      }
      this.utter.push(f);
      if (loud) { this.voiced += 1; this.silent = 0; this.lastActive = Date.now(); this.idleStage = 0; this.levels.push(level); } else this.silent += 1;
      // 1.1 s of quiet ends a sentence (people pause mid-sentence: "mera ek... mitra hai"); a long one runs to 25 s.
      if (this.silent >= 55 || this.utter.length >= 1250) this.turn();
    }
  }

  /** The caller finished speaking: answered now, or with whatever else they say while MEGHNAAD is busy. */
  turn() {
    const frames = this.utter;
    const voiced = this.voiced;
    const levels = this.levels.sort((a, b) => a - b);
    const level = levels.length ? levels[Math.floor(levels.length / 2)] : 0;
    this.utter = []; this.voiced = 0; this.silent = 0; this.loud = 0; this.levels = [];
    // Under 0.16 s of speech is a click or a cough; "haan", "bye" and "namaste" are longer.
    if (voiced < 8) return;
    // Much quieter than the person on the phone: someone talking nearby, not to MEGHNAAD. Not heard, not answered.
    if (this.callerLevel && level < this.callerLevel * BACKGROUND) { noteLive('background'); return; }
    this.waiting.push({ frames, voiced, level });
    if (!this.working) this.work();
  }

  /** Answers in turn; what the caller said meanwhile is put together into one question and answered once. */
  async work() {
    this.working = true;
    try {
      while (this.waiting.length && this.state !== 'done') {
        const batch = this.waiting.splice(0);
        const gap = Buffer.alloc(this.frameBytes() * 15);           // 300 ms between the pieces
        let frames = batch.flatMap((b, i) => (i ? [gap, ...b.frames] : b.frames));
        if (this.carry) { frames = [...this.carry, gap, ...frames]; this.carry = null; }   // the start of the sentence, held back
        if (frames.length > 28 * 50) frames = frames.slice(-28 * 50);  // speech-to-text takes 30 s at most
        await this.ready;
        if (this.caller) await this.answer(frames, batch.reduce((s, b) => s + b.voiced, 0), Math.max(...batch.map((b) => b.level)));
      }
    } catch (e) { console.error('line turn:', e.message); } finally { this.working = false; this.lastActive = Date.now(); }
  }

  async answer(frames, voiced = 99, level = 0) {
    if (this.state === 'done') return;
    const t0 = Date.now();
    const timers = [];
    let filler = null;
    let answered = false;
    try {
      let heard = '', spoke = null;
      let netFail = false;
      const wav = wavOf(Buffer.concat(frames), this.rate);
      // Already talking in another language: its second listen starts with the first (it is nearly always needed).
      const early = OTHER_LANG.has(this.lang) ? secondListen(wav, this.lang).catch(() => null) : null;
      let english = null;
      for (let i = 0; i < 2; i += 1) {
        try { const h = await hear(wav); heard = String(h.transcript ?? '').trim(); spoke = h.languageCode ?? null; netFail = false; break; } catch (e) { console.error('line hear:', e.message); netFail = true; if (i === 0) await new Promise((r) => setTimeout(r, 400)); }
      }
      if (netFail) { noteLive('notHeard'); await this.say(await this.line('network')); return; }
      if (!heard && voiced < 20) return;                 // a short sound with no words in it: not worth "say again"
      // MEGHNAAD's own words coming back (a speakerphone): not a question.
      if (heard && isEcho(heard, this.recentSaid)) { noteLive('echo'); return; }
      // Words were heard: this is how loud the caller is (a voice far quieter later is background).
      if (heard && level) this.callerLevel = this.callerLevel ? Math.max(this.callerLevel * 0.9, level) : level;
      const tHeard = Date.now();
      const low = heard.toLowerCase();
      const control = (kind, line, lang = this.lang) => {
        broadcast('call', { phase: 'answer', heard: heard.slice(0, 200), answer: forPhone(line).slice(0, 300), village: this.caller?.entry.place?.village ?? null, at: new Date().toISOString() });
        logTurn({ at: new Date().toISOString(), heard, rules: kind, intent: kind, subtype: null, via: 'line', sttMs: tHeard - t0, answerMs: 0, filler: null, answer: forPhone(line).slice(0, 160) });
        noteLive('heard');
        return this.say(line, lang);
      };
      // A language asked for, also as one short sentence inside a longer turn ("I want to speak in English. I don't
      // understand Hindi."). If the caller didn't follow the last answer, it is answered again in the new language.
      const sentences = low.split(/[.?!।]+/).map((x) => x.trim()).filter((x) => x && x.split(/\s+/).length <= 9);
      const wantsEnglish = sentences.some((x) => TO_ENGLISH.test(x)) || (low.split(/\s+/).length <= 9 && TO_ENGLISH.test(low));
      const wantsHindi = !wantsEnglish && sentences.some((x) => TO_HINDI.test(x));
      if (heard && (wantsEnglish || wantsHindi) && this.lastQuery && AGAIN_IN.test(low)) {
        this.lang = wantsEnglish ? 'en-IN' : null;
        rememberLang(phoneFarmerId(this.caller.num), this.lang ?? 'hi-IN');
        const again = await lineText(this.caller.num, this.lastQuery.heard, { ...(this.lang ? { lang: this.lang } : {}), ...(this.lastQuery.english ? { english: this.lastQuery.english } : {}) });
        const lead = wantsEnglish ? 'Sure, in English:' : 'Ji, Hindi mein:';
        await control(wantsEnglish ? 'english' : 'hindi', `${lead} ${forPhone(again?.text ?? '')}`, this.lang ?? 'hi-IN');
        return;
      }
      if (heard && wantsEnglish) { this.lang = 'en-IN'; rememberLang(phoneFarmerId(this.caller.num), 'en-IN'); await control('english', "Sure, let's speak in English. What would you like to know?"); return; }
      if (heard && wantsHindi) { this.lang = null; rememberLang(phoneFarmerId(this.caller.num), 'hi-IN'); await control('hindi', 'Theek hai, Hindi mein baat karte hain. Boliye.', 'hi-IN'); return; }
      // The caller steers the call: handled here, at once, without the brain.
      if (heard && low.split(/\s+/).length <= 8) {
        // "Tamil mein bolo", "speak in Kannada": the call goes on in that language (and the next call opens in it).
        const asked = askedLanguage(low);
        if (asked && OTHER_LANG.has(asked)) {
          this.lang = asked;
          this.maybeLang = null;
          rememberLang(phoneFarmerId(this.caller.num), asked);
          await control('language', await this.fromEn(`Sure, let's talk in ${LANG_NAMES[asked]}. What would you like to ask?`), asked);
          return;
        }
        if (SLOWER.test(low)) { this.pace = 0.8; await control('slower', this.last ? `${await this.speakIn('Ji, dheere bolta hoon.', 'Sure, slowly.')} ${this.last}` : await this.speakIn('Ji, dheere bolunga. Boliye.', 'Sure, I will speak slowly. Go ahead.')); return; }
        if (LOUDER.test(low) || REPEAT.test(low)) { await control('repeat', this.last ? `${await this.speakIn('Ji, phir se.', 'Again:')} ${this.last}` : await this.speakIn('Ji, boliye. Main sun raha hoon.', 'Go ahead, I am listening.')); return; }
      }
      // Another Indian language: heard again in its own script, then answered and spoken in it. Hindi words keep the
      // call in Hindi (Marathi and Hindi sound alike to the detector).
      const was = this.lang;
      // One shared word ("ka" in Marathi, "kal" in Punjabi, "ki" in Odia) is not Hindi; two or more are.
      const hindiWords = new Set(low.match(new RegExp(HINDI_WORDS.source, 'g')) ?? []).size;
      // One word or a few letters ("bye", "haan ji") are too little to tell a language by: the call stays in the one it
      // is in. Tamil and Kannada say a lot in two long words ("naale kimalevarma"), so letters count, not words.
      const fewWords = low.split(/\s+/).filter(Boolean).length <= 1 || low.replace(/[^a-z]/g, '').length < 8;
      // A switch needs proof: a clear sentence (3+ words), or a second turn in the same language. A short burst in a noisy
      // hall ("Athu cheyyathirikkunnathaanu" for Hindi) is understood from its English and answered in the call's language.
      const clearSentence = low.split(/\s+/).filter(Boolean).length >= 3 && low.replace(/[^a-z]/g, '').length >= 12;
      if (heard && OTHER_LANG.has(spoke) && !fewWords && hindiWords >= 2) { this.lang = null; this.maybeLang = null; }
      else if (heard && OTHER_LANG.has(spoke) && !fewWords) {
        const second = early && spoke === was ? await early : await secondListen(wav, spoke).catch(() => null);
        if (spoke === was || clearSentence || this.maybeLang === spoke) {
          this.lang = spoke;
          this.maybeLang = null;
          if (second?.native) heard = second.native;
        } else this.maybeLang = spoke;
        english = second?.english ?? null;
      } else if (heard && !fewWords) this.maybeLang = null;
      // English speech gets English answers for this turn (and the call, until Hindi comes back).
      // "Thank you", "ok", "bye" are said in every language: two words of English do not switch the call.
      if (heard && spoke === 'en-IN' && !HINDI_WORDS.test(low) && ENGLISH_WORDS.test(low) && low.split(/\s+/).filter(Boolean).length >= 3) this.lang = 'en-IN';
      else if (heard && spoke === 'hi-IN' && !fewWords && (HINDI_WORDS.test(low) || OTHER_LANG.has(this.lang))) this.lang = null;
      // Called Hindi by the detector, but hardly a Hindi word in it and the rules can't place it (Marathi often comes
      // back as Hindi): the English of it is what gets understood; the answer stays in Hindi, which they follow.
      if (heard && !english && !this.lang && spoke === 'hi-IN' && hindiWords < 2 && !fewWords && classify(heard, this.caller.entry.context).intent === 'unknown') {
        try { english = String((await hearEn(wav, 'unknown'))?.transcript ?? '').trim() || null; } catch { /* the AI reads it */ }
      }
      // The language is remembered for the caller's next call.
      if (this.lang !== was) { rememberLang(phoneFarmerId(this.caller.num), this.lang ?? 'hi-IN'); this.warmHello(); }
      // Understood first (the word rules, instantly); a filler only if this kind of answer is slow.
      const cls = heard ? classify(heard, this.caller.entry.context) : { intent: 'none' };
      if (heard && cls.intent !== 'safety') broadcast('call', { phase: 'heard', heard: heard.slice(0, 200), at: new Date().toISOString() });
      // "Mera ek.": a piece of a sentence the caller is still saying. Wait a moment; if they go on, it is heard again with
      // the rest (one question), not answered "haan ji, boliye" in the middle of it.
      if (['prompt', 'unknown'].includes(cls.intent) && heard.split(/\s+/).length <= 2 && !this.carry) {
        const until = Date.now() + 1500;
        while (Date.now() < until && !this.utter.length && !this.waiting.length) await new Promise((r) => setTimeout(r, 100));
        if (this.utter.length || this.waiting.length) { this.carry = frames; return; }
      }
      // Pests and crop disease described in words go to the farm advisor (about 8-10 s): they get a filler too.
      if (SLOW.has(cls.intent) || (cls.intent === 'event' && ['pest', 'disease', 'wilting'].includes(cls.subtype))) {
        const clearSowing = cls.intent === 'decision';
        const topic = topicOf(heard);
        const line = clearSowing ? SAY.sabha : topic ? `Achha, ${topic} dekh raha hoon.` : SAY.hmm;
        const topicE = topicEn(english ?? heard);
        // In another language only the ready-made fillers: a topic one would have to be translated and voiced first.
        const lineEn = clearSowing ? EN_LINES.sabha : topicE && this.lang === 'en-IN' ? `Okay, let me look into ${topicE}.` : EN_LINES.hmm;
        const show = (text) => broadcast('call', { phase: 'filler', text, at: new Date().toISOString() });
        const fill = async (hi, en) => { const t = await this.speakIn(hi, en); if (answered) return; show(t); this.say(t); };
        // In another language the words are unknown to the rules until ask() translates them, and a weather answer
        // is ready in about 2 s: the filler waits for a really slow answer.
        timers.push(setTimeout(() => { filler = line; fill(line, lineEn); }, clearSowing ? 300 : OTHER_LANG.has(this.lang) ? Math.max(fillerMs, 3000) : fillerMs));
        timers.push(setTimeout(() => { filler = filler ? `${filler} + ${SAY.longer}` : SAY.longer; fill(SAY.longer, EN_LINES.longer); }, longerMs));
      }
      if (slowForTest) await new Promise((r) => setTimeout(r, slowForTest));
      const out = heard ? await lineText(this.caller.num, heard, { ...(this.lang ? { lang: this.lang } : {}), ...(english ? { english } : {}) }) : null;
      timers.forEach(clearTimeout);
      answered = true;
      const safety = out?.intent === 'safety' || cls.intent === 'safety';
      logTurn({ at: new Date().toISOString(), heard: safety ? '(not stored)' : heard, rules: cls.intent, intent: out?.intent ?? null,
        subtype: out?.subtype ?? cls.subtype ?? null, via: out?.via ?? null, sttMs: tHeard - t0, answerMs: Date.now() - tHeard, filler,
        answer: safety ? '(helplines)' : forPhone(out?.text ?? SAY.again).slice(0, 160) });
      if (!out) { noteLive('notHeard'); await this.say(await this.line('again')); return; }
      noteLive('heard');
      // A name was given: its hello for the next call is made now, so that call opens at once.
      if (cls.intent === 'greet' && cls.subtype === 'person' && cls.name) this.warmHello();
      if (!safety) {
        broadcast('call', { phase: 'answer', heard: heard.slice(0, 200), answer: forPhone(out.text).slice(0, 300), village: this.caller.entry.place?.village ?? null, at: new Date().toISOString(), ms: Date.now() - t0 });
      }
      const spoken = await this.answerInLang(forPhone(out.text));
      this.last = spoken;
      if (!CHAT.has(out.intent)) this.lastQuery = { heard, english };   // to answer again in another language
      // A call-back promised ("parso subah 8 baje"): the big screen shows it.
      if (out.reminder) broadcast('call', { phase: 'action', text: `Call-back set: ${out.reminder.days === 1 ? 'tomorrow' : out.reminder.days === 2 ? 'day after tomorrow' : `in ${out.reminder.days} days`}, ${out.reminder.hour}:00`, at: new Date().toISOString() });
      if (!CHAT.has(out.intent) && !safety && out.intent !== 'remind') this.answers.push(spoken.slice(0, 200));
      // "Aur kuch poochhna ho to boliye" once: after that the farmer knows, and silence is fine.
      const addMore = !CHAT.has(out.intent) && out.intent !== 'done' && out.intent !== 'remind' && !this.saidMore;
      if (addMore) this.saidMore = true;
      await this.sayAnswer(addMore ? `${spoken} ${await this.line('more')}` : spoken);
      // "dhanyavaad, bye": said goodbye, the call ends (Exotel goes on to Hangup).
      if (out.bye) { await this.queue; this.end(); }
    } finally { timers.forEach(clearTimeout); }
  }

  dtmf(digit) {
    if (!this.caller || !['1', '2', '3'].includes(String(digit))) return;
    const out = lineKey(this.caller.num, String(digit));
    if (out) { noteLive('keys'); this.say(`${out.text} ${SAY.more}`); }
  }

  /** Quiet on the line after an answer: ask once if they are still there, then say goodbye and hang up. */
  idleCheck() {
    if (this.state !== 'live' || this.working || this.waiting.length || this.saying || this.utter.length || !this.caller) return;
    const quiet = Date.now() - this.lastActive;
    const line = (key) => this.line(key);
    if (this.idleStage === 0 && quiet >= idleMs) { this.idleStage = 1; line('idle').then((t) => this.say(t)); }
    else if (this.idleStage === 1 && quiet >= idleByeMs) { this.idleStage = 2; line('idleBye').then((t) => this.say(t)).then(() => this.end()); }
  }

  end() {
    if (this.state === 'done') return;
    clearInterval(this.idler);
    clearTimeout(this.warnTimer);
    // The advice of this call by SMS, when a bridge phone is set up (a keypad phone keeps it).
    if (this.caller && this.answers.length) smsSummary(this.caller.num, this.answers);
    if (this.state === 'live') broadcast('call', { phase: 'end', at: new Date().toISOString() });
    this.state = 'done';
    clearTimeout(this.timer);
    try { this.ws.close(); } catch { /* already closed */ }
  }
}

/** Takes the WebSocket upgrades for the phone line's stream; everything else is left to others. */
export function attachLineStream(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  server.on('upgrade', (req, socket, head) => {
    const m = String(req.url ?? '').match(PATH);
    if (!m) return;
    if (!lineEnabled() || !hookKeyOk(decodeURIComponent(m[1]))) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const greet = /[?&]greet=1\b/.test(req.url);
    wss.handleUpgrade(req, socket, head, (ws) => {
      const call = new Call(ws, { greet });
      ws.on('message', (data) => {
        let msg;
        try { msg = JSON.parse(String(data)); } catch { return; }
        const ev = msg.event;
        if (ev === 'start') call.start(msg).catch((e) => console.error('line start:', e.message));
        else if (ev === 'media') call.media(msg.media?.payload);
        else if (ev === 'dtmf') call.dtmf(msg.dtmf?.digit);
        else if (ev === 'stop') call.end();
      });
      ws.on('close', () => call.end());
      ws.on('error', () => call.end());
    });
  });
  return wss;
}

/** For tests. */
export function setStreamForTest({ stt, sttIn, translate: tl, tts, pace, filler, longer, slow, idle, idleBye } = {}) {
  if (sttIn) { hearIn = sttIn; hearEn = sttIn; }
  if (tl) tr = tl;
  if (slow != null) slowForTest = slow;
  if (idle != null) idleMs = idle;
  if (idleBye != null) idleByeMs = idleBye;
  if (stt) hear = stt;
  if (tts) voice = tts;
  if (pace != null) paceMs = pace;
  if (filler != null) fillerMs = filler;
  if (longer != null) longerMs = longer;
}
/** For tests. */
export const resetTurns = () => { turnsLog.length = 0; };
