// A live phone conversation (Exotel's Voicebot applet, docs/PHONE-LINE.md): the caller speaks on any phone, even a
// keypad one, and MEGHNAAD answers on the same call. Exotel opens a WebSocket to /api/phone/exotel/<key>/stream and
// sends the caller's audio as 16-bit mono PCM (8 kHz unless it says otherwise) in base64 "media" events; the answer
// goes back the same way, in Sarvam's voice.
// Turn-taking: a pause of about 0.8 s after speech ends the caller's turn. Speech while MEGHNAAD is still thinking is
// kept and answered next; speech while it talks stops it (barge-in, Exotel's "clear"). Keys 1, 2 and 3 are always a
// rain report. Nothing is recorded: each turn's audio goes to Sarvam's speech-to-text and is dropped.
import { WebSocketServer } from 'ws';
import { hookKeyOk, lineEnabled, forPhone, lineDefaultPlace, noteLive, welcomeBody, HELLO, takeAlert } from './exotel.js';
import { lineCaller, lineKey, lineText } from './phone.js';
import { classify } from './ask.js';
import { speechToText, textToSpeech } from './sarvam.js';
import { broadcast } from './events.js';

const PATH = /^\/api\/phone\/exotel\/([^/?#]+)\/stream(?:[?#].*)?$/;
export const LIVE_LINES = {
  hello: 'Haan ji, boliye. Main sun raha hoon.',
  hmm: 'Hmm, achha.',
  longer: 'Bas ek pal aur.',
  sabha: 'Buvai ka faisla hai, Megh Sabha se poochh raha hoon. Ek pal.',
  again: 'Maaf kijiye, samajh nahi aaya. Phir se thoda dheere boliye.',
  more: 'Aur kuch poochhna ho to boliye.',
};
// Only slow answers get a filler, chosen once the sentence is understood: the AI farm advisor (about 6-8 s), the AI
// reading of an unclear sentence, and the Megh Sabha (only for a clear sowing question). Greetings, weather, rain
// reports and place changes answer at once and never hear one.
const SLOW = new Set(['unknown', 'handoff', 'decision']);
const TOPICS = [
  [/\b(bhains|bhens|bhais|gaay|gay|gai|gau|bakri|bail|murgi|pashu|janwar|bachhda|bachhia|bachda|doodh|dudh)\w*/, 'pashu ke baare mein'],
  [/\b(rog|keeda|keede|kida|kide|peela|peeli|pili|daag|murjha|sukh rah|illi|sundi)\w*/, 'fasal ki bimari ke baare mein'],
  [/\b(yojana|samman|pm kisan|bima|loan|karz|karza|subsidy)\w*/, 'yojana ke baare mein'],
  [/\b(mandi|bhav|daam|keemat)\b/, 'mandi ke baare mein'],
  [/\b(khad|urea|dap|beej|bij|seed|sinchai|paani)\w*/, 'kheti ke baare mein'],
];
// The caller steering the call itself: say it again, slower, louder, in English or Hindi.
const REPEAT = /\b(phir se (?:bolo|boliye|batao|bataiye|bolna)|fir se (?:bolo|boliye|batao)|dobara (?:bolo|boliye|batao|bataiye)|ek baar aur|repeat|kya bola|kya kaha|samajh nahi aaya|samjha nahi|nahi samjha|samjhe nahi|sunai nahi (?:diya|de raha|di|aaya)|say (?:that )?again|pardon|didn'?t (?:get|catch|understand))\b/;
const SLOWER = /\b(dheere|dhire|dheeme|aaram se|slow(?:ly)?|slower)\b/;
const LOUDER = /\b(zor se|jor se|louder|awaaz badhao|aawaz badhao|awaz badhao|tez bolo|speak up)\b/;
const TO_ENGLISH = /\b(english mein|english me|in english|speak english|speak in english|angrezi mein|angrezi me)\b/;
const TO_HINDI = /\b(hindi mein|hindi me|in hindi|speak hindi|hindi bolo)\b/;
const HINDI_WORDS = /\b(hai|hain|kya|mein|nahi|karo|karun|baarish|barish|kal|hogi|mera|meri|aap|ji|haan|kaise|kab|ko|ka|ki|se)\b/;
// Languages the phone line can't answer yet (the app answers 23): said politely in Hindi and English.
const OTHER_LANG = new Set(['kn-IN', 'ta-IN', 'te-IN', 'ml-IN', 'bn-IN', 'mr-IN', 'pa-IN', 'od-IN']);
const topicOf = (t) => TOPICS.find(([re]) => re.test(String(t).toLowerCase()))?.[1] ?? null;
// Small talk is answered as it is, without "anything else?" tacked on.
const CHAT = new Set(['greet', 'about', 'done', 'prompt', 'safety', 'set_place', 'clarify', 'off_topic']);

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
let voice = (text, rate, lang = null, pace = 1) => textToSpeech(text, { lang: lang ?? (/[઀-૿]/.test(text) ? 'gu-IN' : 'hi-IN'), codec: 'wav', rate, ...(pace !== 1 ? { pace } : {}) });
let paceMs = 180;                 // a 200 ms chunk every 180 ms: a little ahead of the caller's ear
let fillerMs = 1000, longerMs = 7000;
let slowForTest = 0;              // tests: makes every answer take this long, as the AI advisor does
const MAX_CALL_MS = 6 * 60e3;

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
    this.voiced = 0;
    this.silent = 0;
    this.loud = 0;
    this.floor = 300;
    this.speaking = false;
    this.lang = null;              // 'en-IN' once the caller speaks English; else Hindi (or Gujarati script)
    this.pace = 1;                 // 0.8 after "dheere bolo"
    this.last = null;              // the last answer, for "phir se bolo"
    this.gen = 0;                 // bumped by a barge-in: queued lines of the old answer are dropped
    this.queue = Promise.resolve();
    this.turns = Promise.resolve();
    this.ready = Promise.resolve();
    this.timer = setTimeout(() => this.end(), MAX_CALL_MS);
  }

  frameBytes() { return (this.rate / 50) * 2; }            // 20 ms

  send(obj) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }

  /** Speaks a line: Sarvam's WAV, sent as 200 ms chunks (multiples of 320 bytes, as Exotel asks). */
  say(text, lang = this.lang) {
    const t = forPhone(text);
    const gen = this.gen;
    const pace = this.pace;
    this.queue = this.queue.then(async () => {
      if (!t || this.state === 'done' || gen !== this.gen) return;
      let pcm;
      try { pcm = pcmOf((await voice(t, this.rate, lang, pace)).audio); } catch (e) { console.error('line voice:', e.message); return; }
      if (gen !== this.gen) return;
      const chunk = (this.rate / 5) * 2;                    // 200 ms
      this.speaking = true;
      for (let i = 0; i < pcm.length && this.state !== 'done' && gen === this.gen; i += chunk) {
        let part = pcm.subarray(i, i + chunk);
        if (part.length % 320) part = Buffer.concat([part, Buffer.alloc(320 - (part.length % 320))]);
        this.send({ event: 'media', stream_sid: this.sid, media: { payload: part.toString('base64') } });
        await new Promise((r) => setTimeout(r, paceMs));
      }
      // The last chunks are still playing at the caller's end for about the time they were sent ahead.
      await new Promise((r) => setTimeout(r, Math.min(600, paceMs * 3)));
      this.speaking = false;
    });
    return this.queue;
  }

  /** The caller talked over MEGHNAAD: stop what is playing and drop what was queued. */
  bargeIn() {
    this.gen += 1;
    this.speaking = false;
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
    else if (this.greet) { this.say(HELLO); this.say(await welcomeBody(this.caller?.entry.place).catch(() => 'Boliye, kya poochhna hai?')); }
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
      const bar = this.speaking ? Math.max(min * 2, this.floor * 3) : Math.max(min, this.floor * 3);
      const loud = level > bar;
      if (!this.utter.length) {
        // The noise floor learns only from quiet frames (never the start of a sentence), and stays below speech.
        if (!this.speaking && !loud) this.floor = Math.min(800, this.floor * 0.97 + level * 0.03);
        this.preroll.push(f);
        if (this.preroll.length > 10) this.preroll.shift();
        this.loud = loud ? this.loud + 1 : 0;
        if (this.loud >= (this.speaking ? 10 : 3)) {
          if (this.speaking) this.bargeIn();
          this.utter = [...this.preroll]; this.voiced = this.loud; this.silent = 0; this.preroll = [];
        }
        continue;
      }
      this.utter.push(f);
      if (loud) { this.voiced += 1; this.silent = 0; } else this.silent += 1;
      if (this.silent >= 40 || this.utter.length >= 600) this.turn();   // 0.8 s of quiet, or 12 s
    }
  }

  /** The caller finished speaking: answered after any turn still being answered (nothing said is dropped). */
  turn() {
    const frames = this.utter;
    const voiced = this.voiced;
    this.utter = []; this.voiced = 0; this.silent = 0; this.loud = 0;
    if (voiced < 15) return;                            // under 0.3 s of speech: a cough, not a question
    this.turns = this.turns.then(() => this.ready).then(() => (this.caller ? this.answer(frames) : null)).catch((e) => console.error('line turn:', e.message));
  }

  async answer(frames) {
    if (this.state === 'done') return;
    const t0 = Date.now();
    const timers = [];
    let filler = null;
    try {
      let heard = '', spoke = null;
      try { const h = await hear(wavOf(Buffer.concat(frames), this.rate)); heard = String(h.transcript ?? '').trim(); spoke = h.languageCode ?? null; } catch (e) { console.error('line hear:', e.message); }
      const tHeard = Date.now();
      const low = heard.toLowerCase();
      const control = (kind, line, lang = this.lang) => {
        broadcast('call', { phase: 'answer', heard: heard.slice(0, 200), answer: forPhone(line).slice(0, 300), village: this.caller?.entry.place?.village ?? null, at: new Date().toISOString() });
        logTurn({ at: new Date().toISOString(), heard, rules: kind, intent: kind, subtype: null, via: 'line', sttMs: tHeard - t0, answerMs: 0, filler: null, answer: forPhone(line).slice(0, 160) });
        noteLive('heard');
        return this.say(line, lang);
      };
      // The caller steers the call: handled here, at once, without the brain.
      if (heard && low.split(/\s+/).length <= 8) {
        if (TO_ENGLISH.test(low)) { this.lang = 'en-IN'; await control('english', "Sure, let's speak in English. What would you like to know?"); return; }
        if (TO_HINDI.test(low)) { this.lang = null; await control('hindi', 'Theek hai, Hindi mein baat karte hain. Boliye.', 'hi-IN'); return; }
        if (SLOWER.test(low)) { this.pace = 0.8; await control('slower', this.last ? `${this.lang === 'en-IN' ? 'Sure, slowly.' : 'Ji, dheere bolta hoon.'} ${this.last}` : (this.lang === 'en-IN' ? 'Sure, I will speak slowly. Go ahead.' : 'Ji, dheere bolunga. Boliye.')); return; }
        if (LOUDER.test(low) || REPEAT.test(low)) { await control('repeat', this.last ? `${this.lang === 'en-IN' ? 'Again:' : 'Ji, phir se.'} ${this.last}` : (this.lang === 'en-IN' ? 'Go ahead, I am listening.' : 'Ji, boliye. Main sun raha hoon.')); return; }
      }
      if (heard && OTHER_LANG.has(spoke)) { await control('other_language', 'Maaf kijiye, phone par abhi main Hindi aur English mein baat karta hoon. Sorry, on the phone I speak Hindi and English for now.', 'hi-IN'); return; }
      // English speech gets English answers for this turn (and the call, until Hindi comes back).
      if (heard && spoke === 'en-IN' && !HINDI_WORDS.test(low)) this.lang = 'en-IN';
      else if (heard && spoke === 'hi-IN' && HINDI_WORDS.test(low)) this.lang = null;
      // Understood first (the word rules, instantly); a filler only if this kind of answer is slow.
      const cls = heard ? classify(heard, this.caller.entry.context) : { intent: 'none' };
      if (heard && cls.intent !== 'safety') broadcast('call', { phase: 'heard', heard: heard.slice(0, 200), at: new Date().toISOString() });
      if (SLOW.has(cls.intent)) {
        const clearSowing = cls.intent === 'decision';
        const topic = topicOf(heard);
        const line = clearSowing ? SAY.sabha : topic ? `Achha, ${topic} dekh raha hoon.` : SAY.hmm;
        const show = (text) => broadcast('call', { phase: 'filler', text, at: new Date().toISOString() });
        timers.push(setTimeout(() => { filler = line; show(line); this.say(line); }, clearSowing ? 300 : fillerMs));
        timers.push(setTimeout(() => { filler = filler ? `${filler} + ${SAY.longer}` : SAY.longer; show(SAY.longer); this.say(SAY.longer); }, longerMs));
      }
      if (slowForTest) await new Promise((r) => setTimeout(r, slowForTest));
      const out = heard ? await lineText(this.caller.num, heard, this.lang ? { lang: this.lang } : {}) : null;
      timers.forEach(clearTimeout);
      const safety = out?.intent === 'safety' || cls.intent === 'safety';
      logTurn({ at: new Date().toISOString(), heard: safety ? '(not stored)' : heard, rules: cls.intent, intent: out?.intent ?? null,
        subtype: out?.subtype ?? cls.subtype ?? null, via: out?.via ?? null, sttMs: tHeard - t0, answerMs: Date.now() - tHeard, filler,
        answer: safety ? '(helplines)' : forPhone(out?.text ?? SAY.again).slice(0, 160) });
      if (!out) { noteLive('notHeard'); await this.say(this.lang === 'en-IN' ? 'Sorry, I did not catch that. Please say it again, a little slowly.' : SAY.again); return; }
      noteLive('heard');
      if (!safety) {
        broadcast('call', { phase: 'answer', heard: heard.slice(0, 200), answer: forPhone(out.text).slice(0, 300), village: this.caller.entry.place?.village ?? null, at: new Date().toISOString(), ms: Date.now() - t0 });
      }
      this.last = forPhone(out.text);
      const more = this.lang === 'en-IN' ? 'Anything else, just ask.' : SAY.more;
      await this.say(CHAT.has(out.intent) || out.intent === 'done' ? out.text : `${forPhone(out.text)} ${more}`);
      // "dhanyavaad, bye": said goodbye, the call ends (Exotel goes on to Hangup).
      if (out.bye) { await this.queue; this.end(); }
    } finally { timers.forEach(clearTimeout); }
  }

  dtmf(digit) {
    if (!this.caller || !['1', '2', '3'].includes(String(digit))) return;
    const out = lineKey(this.caller.num, String(digit));
    if (out) { noteLive('keys'); this.say(`${out.text} ${SAY.more}`); }
  }

  end() {
    if (this.state === 'done') return;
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
export function setStreamForTest({ stt, tts, pace, filler, longer, slow } = {}) {
  if (slow != null) slowForTest = slow;
  if (stt) hear = stt;
  if (tts) voice = tts;
  if (pace != null) paceMs = pace;
  if (filler != null) fillerMs = filler;
  if (longer != null) longerMs = longer;
}
/** For tests. */
export const resetTurns = () => { turnsLog.length = 0; };
