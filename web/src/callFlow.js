// The call state machine, kept pure so it can be unit-tested without a browser.
// CallScreen.jsx speaks promptFor(state) every time `turn` changes, then listens if needsListen(state).
// Every phase change that needs a new spoken line increments `turn`.
//
// idle → ringing (missed call) → asking q0..q2 → submitting → (clarify ↺) → readBack → confirmed
//                                         ↘ keypad (2 failures or no SpeechRecognition)   ↘ whichPart → asking (one part) → submitting
// Two silences end the call politely; the missed-call report already sent is kept.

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

/** 'yes' | 'no' | null. Decided by the first word, so "pata nahi kitna" stays null. */
export function classifyYesNo(text) {
  const t = tokens(text);
  if (t.length === 0) return null;
  if (NO.has(t[0])) return 'no';
  if (YES.has(t[0])) return 'yes';
  if (SOFT_YES.has(t[0])) return t.some((w) => NO.has(w)) ? 'no' : 'yes';
  return null;
}

const PART_WORDS = [
  ['der', 'ghant', 'minat', 'minute', 'samay', 'time', 'duration', 'देर', 'घंट', 'मिनट', 'समय', 'સમય', 'કલાક', 'મિનિટ'],
  ['tez', 'tej', 'halk', 'zor', 'jor', 'moosla', 'musla', 'intensity', 'hard', 'तेज', 'हल्क', 'ज़ोर', 'जोर', 'मूसला', 'જોર', 'ધીમ', 'મુશળ'],
  ['mitti', 'mati', 'paani', 'pani', 'geel', 'khet', 'soil', 'water', 'मिट्टी', 'मिटटी', 'पानी', 'गील', 'खेत', 'માટી', 'પાણી', 'ભીન', 'ખેતર'],
];

/** Which question the farmer says was wrong: 0 duration, 1 intensity, 2 soil/water, or null. */
export function classifyPart(text) {
  const t = tokens(text);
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
    whichPart: ['Kya galat hai: der, kitni tez, ya mitti?', 'क्या गलत है: देर, कितनी तेज़, या मिट्टी?'],
    keypad: ['Koi baat nahi. Button dabaiye: 1 halki, 2 tez, 3 moosladhaar.', 'कोई बात नहीं। बटन दबाइए: एक हल्की, दो तेज़, तीन मूसलाधार।'],
    confirmed: ['Dhanyavaad. Ab Megh Sabha se poochh raha hoon.', 'धन्यवाद। अब मेघ सभा से पूछ रहा हूँ।'],
    ended: ['Koi baat nahi, Ramesh bhai. Aapki missed call ki report mil gayi. Dhanyavaad.', 'कोई बात नहीं, रमेश भाई। आपकी मिस्ड कॉल की रिपोर्ट मिल गई। धन्यवाद।'],
    error: ['Maaf kijiye, abhi connection mein dikkat hai. Aapki missed call ki report rakh li hai.', 'माफ़ कीजिए, अभी कनेक्शन में दिक्कत है। आपकी मिस्ड कॉल की रिपोर्ट रख ली है।'],
  },
  'gu-IN': {
    q: [
      ['નમસ્તે રમેશભાઈ, મેઘનાદ બોલું છું. વરસાદ કેટલો સમય પડ્યો?'],
      ['વરસાદ કેટલો જોરદાર હતો? ધીમો, જોરદાર કે મુશળધાર?'],
      ['ખેતરમાં પાણી ભરાયું? માટી કેટલી ભીની છે?'],
    ],
    q0Again: ['વરસાદ કેટલો સમય પડ્યો?'],
    whichPart: ['શું ખોટું છે: સમય, જોર કે માટી?'],
    keypad: ['કોઈ વાંધો નહીં. બટન દબાવો: 1 ધીમો, 2 જોરદાર, 3 મુશળધાર.'],
    confirmed: ['આભાર! હવે મેઘ સભાને પૂછું છું.'],
    ended: ['કોઈ વાંધો નહીં, રમેશભાઈ. તમારી મિસ્ડ કૉલની રિપોર્ટ મળી ગઈ. આભાર!'],
    error: ['માફ કરશો, હમણાં કનેક્શનમાં તકલીફ છે. તમારી મિસ્ડ કૉલની રિપોર્ટ રાખી છે.'],
  },
  'en-IN': {
    q: [
      ['Namaste Ramesh, this is MEGHNAAD. How long did it rain?'],
      ['How hard was the rain? Light, heavy or a downpour?'],
      ['Is water standing in the field? How wet is the soil?'],
    ],
    q0Again: ['How long did it rain?'],
    whichPart: ['What was wrong: how long, how hard, or the soil?'],
    keypad: ['No problem. Press a button: 1 light, 2 heavy, 3 downpour.'],
    confirmed: ['Thank you. Asking the Megh Sabha now.'],
    ended: ["No problem, Ramesh. We've kept your missed-call report. Thank you."],
    error: ["Sorry, there's a connection problem. We've kept your missed-call report."],
  },
};

const line = ([text, say = text], lang) => ({ text, say, lang });

/** The line MEGHNAAD speaks for the current state: { text, say, lang } or null. */
export function promptFor(state) {
  const lang = LINES[state.lang] ? state.lang : 'hi-IN';
  const L = LINES[lang];
  switch (state.phase) {
    case 'asking': {
      const again = state.correcting || state.failures > 0 || state.silences > 0;
      return line(state.qIndex === 0 && again ? L.q0Again : L.q[state.qIndex], lang);
    }
    case 'clarify':
      return line([state.clarify], lang);
    case 'readBack':
      return line([state.readBack], lang);
    case 'whichPart':
      return line(L.whichPart, lang);
    case 'keypad':
      return line(L.keypad, lang);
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

const LISTEN_PHASES = new Set(['asking', 'clarify', 'readBack', 'whichPart']);
export const needsListen = (state) => LISTEN_PHASES.has(state.phase);

// ---------- reducer ----------

export function initialCallState({ farmerId, lang = 'hi-IN' }) {
  return {
    farmerId,
    lang,
    phase: 'idle',
    missedCalls: null,
    qIndex: 0,
    answers: ['', '', ''],
    clarifyAnswers: [],
    correcting: false,
    failures: 0,
    silences: 0,
    turn: 0,
    submit: null,
    submitSeq: 0,
    report: null,
    readBack: null,
    clarify: null,
    viaKeypad: false,
    endedPolitely: false,
    error: null,
  };
}

function submitWith(state, payload) {
  return { ...state, phase: 'submitting', submit: payload, submitSeq: state.submitSeq + 1, failures: 0, silences: 0 };
}

function submitAnswers(state) {
  const text = [...state.answers, ...state.clarifyAnswers].filter(Boolean).join(' ');
  const payload = { farmerId: state.farmerId, text };
  if (state.missedCalls != null) payload.missedCalls = state.missedCalls;
  payload.lang = state.lang;
  return submitWith({ ...state, correcting: false }, payload);
}

function fail(state, fatal = false) {
  const failures = state.failures + 1;
  if (fatal || failures >= 2) return { ...state, phase: 'keypad', failures, turn: state.turn + 1 };
  return { ...state, failures, turn: state.turn + 1 };
}

function heard(state, text) {
  const fresh = { ...state, failures: 0, silences: 0 };
  switch (state.phase) {
    case 'asking': {
      const answers = [...state.answers];
      answers[state.qIndex] = text;
      const next = { ...fresh, answers };
      if (state.correcting || state.qIndex >= 2) return submitAnswers(next);
      return { ...next, qIndex: state.qIndex + 1, turn: state.turn + 1 };
    }
    case 'clarify':
      return submitAnswers({ ...fresh, clarifyAnswers: [...state.clarifyAnswers, text] });
    case 'readBack': {
      const yn = classifyYesNo(text);
      if (yn === 'yes') return { ...fresh, phase: 'confirmed', turn: state.turn + 1 };
      if (yn === 'no') return { ...fresh, phase: 'whichPart', turn: state.turn + 1 };
      return fail(state);
    }
    case 'whichPart': {
      const part = classifyPart(text);
      if (part == null) return fail(state);
      return { ...fresh, phase: 'asking', qIndex: part, correcting: true, turn: state.turn + 1 };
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
      return { ...state, phase: 'asking', qIndex: 0, turn: state.turn + 1 };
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
      if (silences >= 2) return { ...state, silences, phase: 'ended', endedPolitely: true, turn: state.turn + 1 };
      return { ...state, silences, turn: state.turn + 1 };
    }
    case 'KEYPAD': {
      if (state.phase !== 'keypad') return state;
      return submitWith({ ...state, viaKeypad: true }, { farmerId: state.farmerId, missedCalls: event.count, lang: state.lang });
    }
    case 'REPORT_RESULT': {
      if (state.phase !== 'submitting') return state;
      const base = { ...state, report: event.report ?? null, readBack: event.readBack ?? null, clarify: event.clarify ?? null, turn: state.turn + 1 };
      if (state.viaKeypad) return { ...base, phase: 'confirmed' };
      if (event.clarify) return { ...base, phase: 'clarify' };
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
