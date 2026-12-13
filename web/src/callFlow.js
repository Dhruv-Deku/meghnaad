// The call state machine, kept pure so it can be unit-tested without a browser.
// CallScreen.jsx speaks promptFor(state) every time `turn` changes, then listens if needsListen(state).
// Every phase change that needs a new spoken line increments `turn`.
//
// idle → (the farmer types or says anything: START_CHAT) → routing (POST /api/ask) →
// (Run Demo still rings: ringing → open ("kya hua?") → routing)
//   rain_report → asking the questions not yet answered → submitting → (clarify ↺) → readBack → confirmed
//   decision    → deciding (the Megh Sabha answers for that crop and question)
//   forecast, event, answer, handoff → answer (spoken, then "aur kuch?") → open again, or bye
//                                                                         ↘ whichPart → asking (one part) → submitting
// `voice` decides whether MEGHNAAD listens after it speaks (spoken chat) or waits for typing. Two failed listens
// switch to typing; two silences end the chat politely.

// ---------- yes / no / which-part classification (Roman, Devanagari, Gujarati) ----------

const YES = new Set(['haan', 'han', 'haa', 'ha', 'hanji', 'haanji', 'yes', 'ji', 'हाँ', 'हां', 'हा', 'barabar', 'બરાબર', 'હા', 'હાં']);
const SOFT_YES = new Set(['sahi', 'theek', 'thik', 'bilkul', 'correct', 'right', 'सही', 'ठीक', 'बिल्कुल', 'સાચું']);
const NO = new Set(['nahi', 'nahin', 'nai', 'na', 'no', 'नहीं', 'नही', 'ना', 'nathi', 'નથી', 'ના', 'galat', 'गलत', 'wrong']);

function tokens(text) {
  if (!text) return [];
  return String(text)
    .toLowerCase()
    .replace(/[.,!?।॥…"'“”‘’()\-–—:;]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const DONT_KNOW = /pata nahi|pata nahin|maloom nahi|मालूम नहीं|पता नहीं|don'?t know|not sure|ખબર નથી/i;

/**
 * 'yes' | 'no' | null. The first word decides when it can; otherwise a "no" anywhere counts (speech
 * recognition often mangles the start: "nose not no it's not no"). "Pata nahi" (I don't know) stays null.
 */
export function classifyYesNo(text) {
  const t = tokens(text);
  if (t.length === 0 || DONT_KNOW.test(text)) return null;
  if (NO.has(t[0])) return 'no';
  if (YES.has(t[0])) return 'yes';
  if (SOFT_YES.has(t[0])) return t.some((w) => NO.has(w)) ? 'no' : 'yes';
  if (t.some((w) => NO.has(w) || w === 'not')) return 'no';
  if (t.some((w) => YES.has(w))) return 'yes';
  return null;
}

const PART_WORDS = [
  ['der', 'ghant', 'minat', 'minute', 'samay', 'time', 'duration', 'long', 'hour', 'देर', 'घंट', 'मिनट', 'समय', 'સમય', 'કલાક', 'મિનિટ'],
  ['tez', 'tej', 'halk', 'zor', 'jor', 'moosla', 'musla', 'intensity', 'hard', 'heav', 'light', 'downpour', 'drizzl', 'strong', 'तेज', 'हल्क', 'ज़ोर', 'जोर', 'मूसला', 'જોર', 'ધીમ', 'મુશળ'],
  ['mitti', 'mati', 'paani', 'pani', 'geel', 'khet', 'soil', 'water', 'मिट्टी', 'मिटटी', 'पानी', 'गील', 'खेत', 'માટી', 'પાણી', 'ભીન', 'ખેતર'],
];

/** Which of the three questions (0 how long, 1 how hard, 2 water and soil) a sentence already answers. */
export function partsMentioned(text) {
  const t = tokens(text);
  return new Set(PART_WORDS.map((words, i) => (t.some((w) => words.some((k) => w.startsWith(k))) ? i : -1)).filter((i) => i >= 0));
}

/** Which question the farmer says was wrong: 0 duration, 1 intensity, 2 soil/water, or null. */
const ALL_WORDS = ['all', 'everything', 'every', 'sab', 'saara', 'sara', 'सब', 'सारा', 'બધું', 'બધુ'];

/** 0 (how long), 1 (how hard), 2 (water and soil), 'all' (start over), or null. */
export function classifyPart(text) {
  const t = tokens(text);
  if (t.some((w) => ALL_WORDS.includes(w))) return 'all';
  for (let i = 0; i < PART_WORDS.length; i++) {
    if (t.some((w) => PART_WORDS[i].some((k) => w.startsWith(k)))) return i;
  }
  return null;
}

// ---------- spoken lines ----------
// `text` is what the transcript shows; `say` is what the voice reads. For hi-IN we speak Devanagari,
// because a Hindi voice mispronounces Roman Hinglish (server readBack/clarify are spoken as sent).

const LINES = {
  'hi-IN': {
    q: [
      ['Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Baarish kitni der hui?', 'नमस्ते रमेश भाई, मेघनाद बोल रहा हूँ। बारिश कितनी देर हुई?'],
      ['Baarish kitni tez thi? Halki, tez ya moosladhaar?', 'बारिश कितनी तेज़ थी? हल्की, तेज़ या मूसलाधार?'],
      ['Khet mein paani ruka? Mitti kitni geeli hai?', 'खेत में पानी रुका? मिट्टी कितनी गीली है?'],
    ],
    q0Again: ['Baarish kitni der hui?', 'बारिश कितनी देर हुई?'],
    open: ['Namaste Ramesh bhai, MEGHNAAD bol raha hoon. Bataiye, kya hua? Baarish kitni der hui, ya kuch aur poochna hai?', 'नमस्ते रमेश भाई, मेघनाद बोल रहा हूँ। बताइए, क्या हुआ? बारिश कितनी देर हुई, या कुछ और पूछना है?'],
    more: ['Aur kuch poochna hai?', 'और कुछ पूछना है?'],
    deciding: ['Achha. Megh Sabha se poochh raha hoon.', 'अच्छा। मेघ सभा से पूछ रहा हूँ।'],
    bye: ['Theek hai Ramesh bhai, dhanyavaad. Baarish ho to mujhe bataiye.', 'ठीक है रमेश भाई, धन्यवाद। बारिश हो तो मुझे बताइए।'],
    whichPart: ['Kya galat hai: der, kitni tez, ya mitti?', 'क्या गलत है: देर, कितनी तेज़, या मिट्टी?'],
    confirmed: ['Dhanyavaad. Ab Megh Sabha se poochh raha hoon.', 'धन्यवाद। अब मेघ सभा से पूछ रहा हूँ।'],
    ended: ['Koi baat nahi, Ramesh bhai. Jab chahein phir likhiye ya boliye. Dhanyavaad.', 'कोई बात नहीं, रमेश भाई। जब चाहें फिर लिखिए या बोलिए। धन्यवाद।'],
    error: ['Maaf kijiye, abhi connection mein dikkat hai. Thodi der baad phir koshish kijiye.', 'माफ़ कीजिए, अभी कनेक्शन में दिक्कत है। थोड़ी देर बाद फिर कोशिश कीजिए।'],
  },
  'gu-IN': {
    q: [
      ['નમસ્તે રમેશભાઈ, મેઘનાદ બોલું છું. વરસાદ કેટલો સમય પડ્યો?'],
      ['વરસાદ કેટલો જોરદાર હતો? ધીમો, જોરદાર કે મુશળધાર?'],
      ['ખેતરમાં પાણી ભરાયું? માટી કેટલી ભીની છે?'],
    ],
    q0Again: ['વરસાદ કેટલો સમય પડ્યો?'],
    open: ['નમસ્તે રમેશભાઈ, મેઘનાદ બોલું છું. બોલો, શું થયું? વરસાદ કેટલો સમય પડ્યો, કે બીજું કંઈ પૂછવું છે?'],
    more: ['બીજું કંઈ પૂછવું છે?'],
    deciding: ['સારું. મેઘ સભાને પૂછું છું.'],
    bye: ['સારું રમેશભાઈ, આભાર. વરસાદ પડે તો મને કહેજો.'],
    whichPart: ['શું ખોટું છે: સમય, જોર કે માટી?'],
    confirmed: ['આભાર! હવે મેઘ સભાને પૂછું છું.'],
    ended: ['કોઈ વાંધો નહીં, રમેશભાઈ. જ્યારે ઈચ્છો ત્યારે ફરી લખો કે બોલો. આભાર!'],
    error: ['માફ કરશો, હમણાં કનેક્શનમાં તકલીફ છે. થોડી વાર પછી ફરી પ્રયત્ન કરો.'],
  },
  'en-IN': {
    q: [
      ['Namaste Ramesh, this is MEGHNAAD. How long did it rain?'],
      ['How hard was the rain? Light, heavy or a downpour?'],
      ['Is water standing in the field? How wet is the soil?'],
    ],
    q0Again: ['How long did it rain?'],
    open: ['Namaste Ramesh, this is MEGHNAAD. Tell me, what happened? How long did it rain, or is there something else you want to ask?'],
    more: ['Anything else?'],
    deciding: ['Okay. Asking the Megh Sabha.'],
    bye: ['Okay Ramesh, thank you. Tell me when it rains.'],
    whichPart: ['What was wrong: how long, how hard, or the soil?'],
    confirmed: ['Thank you. Asking the Megh Sabha now.'],
    ended: ['No problem, Ramesh. Write or speak again whenever you like. Thank you.'],
    error: ["Sorry, there's a connection problem. Please try again in a moment."],
  },
};

const line = ([text, say = text], lang) => ({ text, say, lang });

/**
 * The line MEGHNAAD speaks for the current state: { text, say, lang } or null. For a language without its
 * own lines here (Tamil, Bengali...), the English line comes back with `translate: true` for the screen to
 * translate; the server's answers, read-backs and follow-ups arrive already translated (`tail` is the bit
 * still to translate after an answer).
 */
export function promptFor(state) {
  const own = Boolean(LINES[state.lang]);
  const L = LINES[own ? state.lang : 'en-IN'];
  const p = promptLine(state, L, own ? state.lang : 'en-IN');
  if (!p || own) return p;
  const fromServer = state.phase === 'clarify' || state.phase === 'readBack' || state.phase === 'answer';
  return fromServer ? { ...p, lang: state.lang } : { ...p, lang: state.lang, translate: true };
}

function promptLine(state, L, lang) {
  switch (state.phase) {
    case 'open':
      return line(L.open, lang);
    case 'answer':
      // The server's answer (Roman Hinglish or English, spoken as sent), then "anything else?", unless the
      // answer already ends with a question ("majama, tame kem cho?").
      if (/[?？]\s*$/.test(state.answer ?? '')) return { text: state.answer, say: state.answer, lang };
      if (!LINES[state.lang]) return { text: state.answer, say: state.answer, lang, tail: L.more[0] };
      return { text: `${state.answer} ${L.more[0]}`, say: `${state.answer} ${L.more[1] ?? L.more[0]}`, lang };
    case 'deciding':
      return line(L.deciding, lang);
    case 'bye':
      return line(L.bye, lang);
    case 'asking': {
      const again = state.correcting || state.failures > 0 || state.silences > 0 || (state.opened && state.qIndex === 0);
      return line(state.qIndex === 0 && again ? L.q0Again : L.q[state.qIndex], lang);
    }
    case 'clarify':
      return line([state.clarify], lang);
    case 'readBack':
      return line([state.readBack], lang);
    case 'whichPart':
      return line(L.whichPart, lang);
    case 'confirmed':
      return line(L.confirmed, lang);
    case 'ended':
      return line(L.ended, lang);
    case 'error':
      return line(L.error, lang);
    default:
      return null;
  }
}

const LISTEN_PHASES = new Set(['open', 'answer', 'asking', 'clarify', 'readBack', 'whichPart']);
export const needsListen = (state) => LISTEN_PHASES.has(state.phase);

/**
 * The option a follow-up offers at its end: "Mitti kitni geeli hai? Ek bitta?" → "Ek bitta". Null when the
 * end is a choice ("Ek ghante se kam ya zyada?"), where "haan" means nothing.
 */
export function offeredOption(question) {
  const parts = String(question ?? '').split('?').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  if (/(^|\s)(ya|or|या|કે|અથવા)(\s|$)/i.test(last)) return null;
  return last;
}

export const MAX_CLARIFY = 2;

// ---------- reducer ----------

export function initialCallState({ farmerId, lang = 'hi-IN' }) {
  return {
    farmerId,
    lang,
    phase: 'idle',
    missedCalls: null,
    qIndex: 0,
    answers: ['', '', ''],
    clarifyAnswers: [], // { part, text }: which question each follow-up answer was about
    opened: false,      // the farmer has answered the open question ("kya hua?")
    voice: false,       // the farmer is speaking (listen after each line) rather than typing
    ask: null,          // the sentence being sorted by POST /api/ask
    askSeq: 0,
    answer: null,       // MEGHNAAD's spoken answer to a question that wasn't a rain report
    decision: null,     // { crop, question, text, id } for the Megh Sabha
    pending: null,      // { crop, question } asked together with a rain report: answered after the read-back
    context: null,      // the last answer's context from /api/ask, so "aur kal?" can follow on
    clarifyRounds: 0,
    correcting: false,
    failures: 0,
    silences: 0,
    turn: 0,
    submit: null,
    submitSeq: 0,
    report: null,
    readBack: null,
    clarify: null,
    endedPolitely: false,
    error: null,
  };
}

function submitWith(state, payload) {
  return { ...state, phase: 'submitting', submit: payload, submitSeq: state.submitSeq + 1, failures: 0, silences: 0 };
}

function submitAnswers(state) {
  const text = [...state.answers, ...state.clarifyAnswers.map((c) => c.text)].filter(Boolean).join(' ');
  const payload = { farmerId: state.farmerId, text };
  if (state.missedCalls != null) payload.missedCalls = state.missedCalls;
  payload.lang = state.lang;
  return submitWith({ ...state, correcting: false }, payload);
}

function fail(state, fatal = false) {
  const failures = state.failures + 1;
  // The microphone isn't working out: stay on this question and let the farmer type.
  if (fatal || failures >= 2) return { ...state, failures, voice: false, turn: state.turn + 1 };
  return { ...state, failures, turn: state.turn + 1 };
}

/** A rain report from the open question: keep the words, then ask only what they left out. */
function continueRainReport(state, text, r = {}) {
  const answers = [text, '', ''];
  const said = partsMentioned(text);
  const q = [0, 1, 2].find((i) => !said.has(i));
  // "do ghante baarish hui, ab moongfali boun?": the question is kept for the Megh Sabha after the read-back.
  const pending = r.question !== undefined && (r.question || r.crop) ? { crop: r.crop ?? null, question: r.question ?? null } : null;
  const next = { ...state, answers, opened: true, failures: 0, silences: 0, pending };
  if (q == null) return submitAnswers(next);
  return { ...next, phase: 'asking', qIndex: q, turn: state.turn + 1 };
}

function heard(state, text) {
  const fresh = { ...state, failures: 0, silences: 0 };
  switch (state.phase) {
    case 'open':
    case 'answer':
      return { ...fresh, phase: 'routing', ask: { farmerId: state.farmerId, text, lang: state.lang, context: state.context }, askSeq: state.askSeq + 1 };
    case 'asking': {
      const answers = [...state.answers];
      answers[state.qIndex] = text;
      const next = { ...fresh, answers };
      if (state.correcting) return submitAnswers(next);
      // "Do ghante moosladhaar hui, khet bhar gaya" answers all three: don't ask what was already said.
      const said = partsMentioned(answers.join(' '));
      let q = state.qIndex + 1;
      while (q <= 2 && said.has(q)) q++;
      if (q > 2) return submitAnswers(next);
      return { ...next, qIndex: q, turn: state.turn + 1 };
    }
    case 'clarify': {
      // "Haan" to "Mitti kitni geeli hai? Ek bitta?" means "ek bitta": send the offered option with the answer.
      const offered = classifyYesNo(text) === 'yes' ? offeredOption(state.clarify) : null;
      const part = classifyPart(state.clarify);
      const entry = { part: typeof part === 'number' ? part : null, text: offered ? `${text} ${offered}` : text };
      return submitAnswers({ ...fresh, clarifyAnswers: [...state.clarifyAnswers, entry] });
    }
    case 'readBack': {
      const yn = classifyYesNo(text);
      if (yn === 'yes') return { ...fresh, phase: 'confirmed', turn: state.turn + 1 };
      if (yn === 'no') return { ...fresh, phase: 'whichPart', turn: state.turn + 1 };
      return fail(state);
    }
    case 'whichPart': {
      const part = classifyPart(text);
      if (part == null) return fail(state);
      if (part === 'all') {
        return { ...fresh, phase: 'asking', qIndex: 0, correcting: false, clarifyAnswers: [], clarifyRounds: 0, turn: state.turn + 1 };
      }
      // Drop follow-up answers about the part being corrected, or the old words would win again.
      const keep = state.clarifyAnswers.filter((c) => c.part !== part);
      return { ...fresh, phase: 'asking', qIndex: part, correcting: true, clarifyAnswers: keep, clarifyRounds: 0, turn: state.turn + 1 };
    }
    default:
      return state;
  }
}

export function callReducer(state, event) {
  switch (event.type) {
    case 'SET_LANG':
      return { ...state, lang: event.lang };
    case 'MISSED_CALL':
      return {
        ...initialCallState({ farmerId: state.farmerId, lang: state.lang }),
        phase: 'ringing',
        missedCalls: event.count,
        turn: state.turn + 1, // aborts any line still being spoken or heard
        submitSeq: state.submitSeq,
      };
    case 'ANSWER_CALL':
      if (state.phase !== 'ringing') return state;
      return { ...state, phase: 'open', voice: true, turn: state.turn + 1 };
    case 'START_CHAT': {
      // The farmer's first message, typed or spoken, from a quiet phone: no missed call, no fixed questions.
      if (!['idle', 'confirmed', 'ended', 'error', 'deciding', 'bye'].includes(state.phase)) return state;
      const text = String(event.text ?? '').trim();
      if (!text) return state;
      return {
        ...initialCallState({ farmerId: state.farmerId, lang: state.lang }),
        phase: 'routing', voice: Boolean(event.voice), ask: { farmerId: state.farmerId, text, lang: state.lang },
        askSeq: state.askSeq + 1, submitSeq: state.submitSeq, turn: state.turn + 1,
      };
    }
    case 'VOICE':
      return { ...state, voice: Boolean(event.on) };
    case 'ASK_RESULT': {
      if (state.phase !== 'routing') return state;
      const text = state.ask?.text ?? '';
      const r = event.result ?? {};
      // "Tamil mein bolo": the server says yes in Tamil and the call goes on in it.
      const withCtx = { ...state, context: r.context ?? null, ...(r.newLang ? { lang: r.newLang } : {}) };
      if (r.intent === 'decision') {
        return { ...withCtx, phase: 'deciding', decision: { crop: r.crop ?? null, question: r.question ?? null, text, id: state.askSeq }, turn: state.turn + 1 };
      }
      if (r.intent === 'done') return { ...withCtx, phase: 'bye', turn: state.turn + 1 };
      if (r.speech?.text) return { ...withCtx, phase: 'answer', answer: r.speech.text, turn: state.turn + 1 };
      // rain_report, or anything we can't read: the rain questions. For a translated language the English
      // the server understood is what the questions and the report work from.
      return continueRainReport(withCtx, r.understood ?? text, r);
    }
    case 'ASK_ERROR':
      // The router is down: carry on as the plain rain-report call, which works offline.
      if (state.phase !== 'routing') return state;
      return continueRainReport(state, state.ask?.text ?? '');
    case 'HEARD':
      return heard(state, String(event.text ?? '').trim());
    case 'REASK':
      // Ask the current question again (after the microphone is fixed).
      if (!LISTEN_PHASES.has(state.phase)) return state;
      return { ...state, turn: state.turn + 1 };
    case 'LISTEN_FAILED':
      if (!LISTEN_PHASES.has(state.phase)) return state;
      return fail(state, Boolean(event.fatal));
    case 'SILENCE': {
      if (!LISTEN_PHASES.has(state.phase)) return state;
      const silences = state.silences + 1;
      if (state.phase === 'answer') return { ...state, silences, phase: 'bye', turn: state.turn + 1 };  // no more questions
      if (silences >= 2) return { ...state, silences, phase: 'ended', endedPolitely: true, turn: state.turn + 1 };
      return { ...state, silences, turn: state.turn + 1 };
    }
    case 'REPORT_RESULT': {
      if (state.phase !== 'submitting') return state;
      const base = { ...state, report: event.report ?? null, readBack: event.readBack ?? null, clarify: event.clarify ?? null, turn: state.turn + 1 };
      // At most MAX_CLARIFY follow-ups, so a word the recognizer keeps mishearing can't trap the call.
      if (event.clarify && state.clarifyRounds < MAX_CLARIFY) return { ...base, phase: 'clarify', clarifyRounds: state.clarifyRounds + 1 };
      if (!event.readBack) return { ...base, phase: 'confirmed' };
      return { ...base, phase: 'readBack' };
    }
    case 'REPORT_ERROR':
      return { ...state, phase: 'error', error: event.message ?? 'Unknown error', turn: state.turn + 1 };
    case 'HANG_UP':
      return { ...initialCallState({ farmerId: state.farmerId, lang: state.lang }), turn: state.turn + 1, submitSeq: state.submitSeq };
    default:
      return state;
  }
}

/**
 * A heard sentence clear enough to switch the call to the language it was heard in: three words or more ("ok" and
 * "bye" are said in every language), and not Hindi that the detector called Marathi or Gujarati (two Hindi words, in
 * either script, keep it Hindi).
 */
export function shouldSwitch(text, lang) {
  const t = String(text ?? '').toLowerCase();
  if (t.split(/\s+/).filter(Boolean).length < 3) return false;
  const hindi = (t.match(/(^|[\s,.?!])(है|हैं|में|नहीं|क्या|हूँ|हूं|kya|hai|mein|nahi|hoon)(?=$|[\s,.?!])/g) ?? []).length;
  return lang === 'hi-IN' || hindi < 2;
}
