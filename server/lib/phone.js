// Keypad phones: missed calls and SMS, through an Android phone with a SIM (docs/PHONE-BRIDGE.md).
// The same register and answers serve a real phone line too (lib/exotel.js, docs/PHONE-LINE.md).
// The bridge phone posts each missed call and SMS here and sends the replies this module queues.
//   GAON CHITAL            -> registers the caller's village (once)
//   1, 2 or 3 missed calls -> light, heavy or very heavy rain, filed on the caller's village, SMS back
//   any other SMS          -> answered like the chat: "kal baarish hogi?", "moongfali boun?", "2 ghante tez baarish"
// Numbers stay on this server (state/phones.json, gitignored and in the Docker volume); the map and the
// reports carry only a short hash of the number, never the number itself.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SERVER_DIR, haversineKm } from './data.js';
import { parseReport } from '../parser/index.js';
import { addReport, neighbourCheck, confirmReport } from './reports.js';
import { broadcast } from './events.js';
import { todayIST } from './live.js';
import { ask, searchPlaces } from './ask.js';
import { runSabha } from '../agents/index.js';
import { schedule, whenLabel } from './reminders.js';
import { setVillageAsker, answerObservation } from './observations.js';
import { fromEnglish } from './lang.js';

const STORE = process.env.PHONES_FILE ?? join(SERVER_DIR, 'state', 'phones.json');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';

/** The phone bridge works only with a shared key, so nobody else can post calls or read the outbox. */
export const bridgeEnabled = () => Boolean(process.env.PHONE_BRIDGE_KEY);
export const bridgeKeyOk = (key) => bridgeEnabled() && typeof key === 'string' && key === process.env.PHONE_BRIDGE_KEY;

// ---------- numbers and the village register ----------
/** +91 98765 43210, 098765 43210 and 9876543210 are one number. */
export function cleanNumber(n) {
  const d = String(n ?? '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d.length >= 6 && d.length <= 15 ? d : null;
}
const idOf = (num) => `phone-${createHash('sha256').update(num).digest('hex').slice(0, 10)}`;
/** The farmer id a phone number answers as (memory.js keys on it; the number itself is never stored there). */
export const phoneFarmerId = (num) => idOf(num);

const phones = new Map();       // number -> { place, lang, context, at }
if (persist && existsSync(STORE)) {
  try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(STORE, 'utf8')))) phones.set(k, v); } catch { /* start empty */ }
}
function save() {
  if (!persist) return;
  try { mkdirSync(dirname(STORE), { recursive: true }); writeFileSync(STORE, JSON.stringify(Object.fromEntries(phones))); } catch (e) { console.error('phones not saved:', e.message); }
}

// ---------- the outbox the bridge phone sends ----------
let outbox = [];
let seq = 0;
function sms(to, text) {
  const t = String(text).replace(/\s+/g, ' ').trim();
  outbox.push({ id: `s${Date.now().toString(36)}${seq++}`, to, text: t.length > 459 ? `${t.slice(0, 456)}...` : t });
  if (outbox.length > 500) outbox.shift();
}
export const pendingSms = () => outbox.slice(0, 20);
/** After a call: the advice in one SMS (a keypad phone keeps it), sent by the bridge phone when one is set up. */
export function smsSummary(num, lines = []) {
  if (!process.env.PHONE_BRIDGE_KEY || !num || !lines.length) return false;
  sms(num, `MEGHNAAD: ${lines.slice(-2).join(' ')}`.slice(0, 320));
  return true;
}
export function ackSms(ids = []) {
  const done = new Set(ids);
  outbox = outbox.filter((m) => !done.has(m.id));
  return { left: outbox.length };
}

// ---------- replies (Roman Hindi fits one plain SMS; Gujarati if the farmer wrote Gujarati) ----------
const INTENSITY = { hi: { light: 'halki', heavy: 'tez', downpour: 'moosladhaar' }, gu: { light: 'હળવો', heavy: 'જોરદાર', downpour: 'મુશળધાર' } };
const SAY = {
  hi: {
    register: 'MEGHNAAD: pehle apna gaon bhejiye, jaise: GAON CHITAL',
    registered: (p) => `MEGHNAAD: ${p} darj. Baarish ke baad missed call dijiye: 1 baar halki, 2 baar tez, 3 baar moosladhaar. Sawaal SMS kijiye, jaise: KAL BAARISH HOGI?`,
    notFound: (q) => `MEGHNAAD: "${q}" nahi mila. Paas ke bade gaon ya taluka ka naam bhejiye: GAON <naam>`,
    filed: (v, i, mm) => `MEGHNAAD: ${v} mein ${i} baarish darj (lagbhag ${mm} mm, andaza). Dhanyavaad! Salah ke liye SMS: MOONGFALI BOUN?`,
    filedText: (v, what) => `MEGHNAAD: ${v} ki khabar darj: ${what}. Dhanyavaad! Galat ho to naya SMS bhejiye.`,
    filedCall: (v, i, mm) => `${v} mein ${i} baarish darj, lagbhag ${mm} millimeter, andaza. Dhanyavaad! Salah chahiye to phir call karke poochhiye.`,
    filedCallText: (v, what) => `${v} ki khabar darj: ${what}. Dhanyavaad! Galat ho to phir call kijiye.`,
    busy: 'MEGHNAAD: ek minute mein bahut khabrein aayi. Thodi der baad bhejiye.',
    done: 'MEGHNAAD: theek hai ji. Aur kuch poochhna ho to boliye.',
    bye: 'MEGHNAAD: dhanyavaad! Kabhi bhi call kijiye. Namaste.',
    whichCrop: 'MEGHNAAD: kis fasal ke baare mein poochh rahe hain? Fasal ka naam boliye, jaise: moongfali boun?',
    confirmAsk: (v) => `MEGHNAAD: ${v} ke paas baarish ki khabar aayi. Aapke yahan bhi hui? 2 minute mein missed call: 1 baar = haan, 2 baar = nahi.`,
    confirmed: (yes) => `MEGHNAAD: dhanyavaad, aapka jawab darj (${yes ? 'haan' : 'nahi'}). Aap gaon ke baarish-saathi hain.`,
  },
  gu: {
    register: 'MEGHNAAD: પહેલાં તમારું ગામ મોકલો, જેમ કે: ગામ ચિતલ',
    registered: (p) => `MEGHNAAD: ${p} નોંધ્યું. વરસાદ પછી મિસ્ડ કૉલ આપો: 1 વાર હળવો, 2 વાર જોરદાર, 3 વાર મુશળધાર. સવાલ SMS કરો, જેમ કે: કાલે વરસાદ આવશે?`,
    notFound: (q) => `MEGHNAAD: "${q}" મળ્યું નહીં. નજીકના મોટા ગામ કે તાલુકાનું નામ મોકલો: ગામ <નામ>`,
    filed: (v, i, mm) => `MEGHNAAD: ${v} માં ${i} વરસાદ નોંધ્યો (આશરે ${mm} mm, અંદાજ). આભાર! સલાહ માટે SMS: મગફળી વાવું?`,
    filedText: (v, what) => `MEGHNAAD: ${v} ની વાત નોંધી: ${what}. આભાર! ખોટું હોય તો નવો SMS મોકલો.`,
    filedCall: (v, i, mm) => `${v} માં ${i} વરસાદ નોંધ્યો, આશરે ${mm} મિલીમીટર, અંદાજ. આભાર! સલાહ જોઈએ તો ફરી કૉલ કરીને પૂછો.`,
    filedCallText: (v, what) => `${v} ની વાત નોંધી: ${what}. આભાર! ખોટું હોય તો ફરી કૉલ કરો.`,
    busy: 'MEGHNAAD: એક મિનિટમાં ઘણા સંદેશ આવ્યા. થોડી વાર પછી મોકલો.',
    done: 'MEGHNAAD: બરાબર. બીજું કંઈ પૂછવું હોય તો બોલો.',
    bye: 'MEGHNAAD: આભાર! ગમે ત્યારે ફોન કરજો. નમસ્તે.',
    whichCrop: 'MEGHNAAD: કયા પાક વિશે પૂછો છો? પાકનું નામ બોલો, જેમ કે: મગફળી વાવું?',
    confirmAsk: (v) => `MEGHNAAD: ${v} પાસે વરસાદના સમાચાર આવ્યા. તમારે ત્યાં પણ પડ્યો? 2 મિનિટમાં મિસ્ડ કૉલ: 1 વાર = હા, 2 વાર = ના.`,
    confirmed: (yes) => `MEGHNAAD: આભાર, તમારો જવાબ નોંધ્યો (${yes ? 'હા' : 'ના'}). તમે ગામના વરસાદ-સાથી છો.`,
  },
};
// A caller who speaks English hears English (the phone line's own lines; the rest comes from the chat's English).
SAY.en = { ...SAY.hi,
  done: 'MEGHNAAD: All right. Ask me anything else.',
  bye: 'MEGHNAAD: Thank you! Call any time. Goodbye.',
  whichCrop: 'MEGHNAAD: Which crop are you asking about? Say its name, for example: should I sow groundnut?',
  busy: 'MEGHNAAD: Too many reports in a minute. Please try again shortly.',
  filedCall: (v, i, mm) => `${i} rain recorded for ${v}, about ${mm} millimetres, an estimate. Thank you! Call again for advice.`,
  filedCallText: (v, what) => `Recorded for ${v}: ${what}. Thank you! If it is wrong, call again.`,
};
SAY.en.filedCall = (v, i, mm) => `${{ halki: 'Light', tez: 'Heavy', moosladhaar: 'Very heavy' }[i] ?? i} rain recorded for ${v}, about ${mm} millimetres, an estimate. Thank you! Call again for advice.`;
const BYE = /\b(bye|by|alvida|phir milenge|fir milenge|chalta hoon|chalti hoon|rakhta hoon|rakhti hoon|rakh raha|good ?night|tata|goodbye|i will go|i'll go|i am going|i'm going|i am leaving|i'm leaving|i will leave|i'll leave|come back|see you|poi varugiren|poitu varen)\b/i;
/** The SMS / phone lines (for warming their voices). */
export const PHONE_SAY = SAY;
const langOfText = (t) => (/[઀-૿]/.test(t) ? 'gu' : 'hi');
const REGISTER = /^\s*(?:gaon|gaanv|gaam|gam|village|गाँव|गांव|ગામ)\s*[:\-]?\s+(.{2,60})$/iu;

// One phone may send 5 reports a minute; all phones together 120 (the same caps as the QR report page).
const recent = new Map();
let recentAll = [];
function overLimit(id) {
  const now = Date.now();
  recentAll = recentAll.filter((t) => now - t < 60e3);
  const mine = (recent.get(id) ?? []).filter((t) => now - t < 60e3);
  if (mine.length >= 5 || recentAll.length >= 120) return true;
  recent.set(id, [...mine, now]);
  recentAll.push(now);
  return false;
}

function fileReport(num, entry, { text = '', missedCalls = null, channel = null }) {
  const id = idOf(num);
  if (overLimit(id)) return { error: 'busy' };
  const { report, readBack } = parseReport({ text, missedCalls, lang: 'hi-IN' });
  const p = entry.place;
  const day = todayIST();
  const check = neighbourCheck(p.lat, p.lon, report.rainMm, day);
  const saved = addReport({ farmerId: id, date: day, village: p.village, lat: p.lat, lon: p.lon, rainMm: report.rainMm,
    trust: report.flags.length ? 0.05 : check.trust, provisional: report.provisional, flags: report.flags,
    source: 'field', lang: entry.lang === 'gu' ? 'gu-IN' : 'hi-IN', channel: channel ?? (missedCalls ? 'missed_call' : 'sms') });
  broadcast('report', saved);
  return { report, readBack, saved };
}

// ---------- neighbours confirm: "did it rain at yours too?" ----------
// A new real report asks up to 3 registered phones within 15 km. For the next 2 minutes their missed calls are an
// answer, not a report: 1 ring = yes, 2 = no (or an SMS "haan" / "nahi"). A yes turns the report green on the map.
const NEIGHBOUR_KM = 15;
// A neighbour may answer hours later (a call back, an SMS when they see it): their "haan" counts for 6 hours.
let confirmMs = Number(process.env.PHONE_CONFIRM_MS) || 6 * 3600e3;
export const setConfirmMs = (ms) => { confirmMs = ms; };
const waiting = new Map();      // number -> { reportId, until }

/** Ask the nearest registered phones to confirm a new report. Returns how many were asked. */
export function askNeighbours(report, { except = null } = {}) {
  if (!report?.id || report.lat == null || report.simulated) return 0;
  // The two nearest, each at most once a day (the same rules as the village check of what was heard in passing).
  const near = [...phones.entries()]
    .filter(([num, e]) => num !== except && e.place?.lat != null && idOf(num) !== report.farmerId && !askedLately(num))
    .map(([num, e]) => ({ num, e, km: haversineKm(report.lat, report.lon, e.place.lat, e.place.lon) }))
    .filter((x) => x.km <= NEIGHBOUR_KM && !(waiting.get(x.num)?.until > Date.now()))
    .sort((a, b) => a.km - b.km)
    .slice(0, 2);
  // in the server log (no numbers): who could be asked, and how far the nearest is
  console.log(`neighbour check for ${report.village}: ${near.length} asked of ${[...phones.values()].filter((e) => e.place?.lat != null).length} phones with a place`);
  for (const { num, e } of near) {
    askedToday.set(num, Date.now());
    waiting.set(num, { reportId: report.id, until: Date.now() + confirmMs });
    // a call when calls can be placed ("haan" or "nahi" on the call settles it), else an SMS by the bridge phone
    if (dial) dial(num, { text: `Namaste! Meghnaad bol raha hoon. ${report.village ?? 'Aapke paas'} mein ek kisan ne baarish bataayi hai. Kya aapke yahan bhi baarish hui? Haan ya nahi boliye.` })
      .then((out) => { if (!out?.ok) { console.log(`neighbour call not placed: ${out?.error ?? 'no answer'}`); sms(num, (SAY[e.lang] ?? SAY.hi).confirmAsk(report.village)); } }).catch(() => sms(num, (SAY[e.lang] ?? SAY.hi).confirmAsk(report.village)));
    else sms(num, (SAY[e.lang] ?? SAY.hi).confirmAsk(report.village));
  }
  return near.length;
}

/** Records a neighbour's yes or no; returns the thank-you (sent by SMS unless a phone line speaks it). */
function answerConfirm(num, yes, { quiet = false } = {}) {
  const w = waiting.get(num);
  waiting.delete(num);
  const r = confirmReport(w.reportId, yes, idOf(num));
  if (r) broadcast('report', r);
  const text = (SAY[phones.get(num)?.lang] ?? SAY.hi).confirmed(yes);
  if (!quiet) sms(num, text);
  return text;
}
const confirming = (num) => (waiting.get(num)?.until ?? 0) > Date.now();

// ---------- the village checks what one farmer mentioned in passing (observations.js) ----------
// One or two other registered farmers nearby (the nearest first, each asked at most once a day) are called, or sent an
// SMS by the bridge phone when calls can't be placed: "Chital mein ek kisan ne bataya ki baarish ho rahi hai. Aapke
// yahan bhi?" Their "haan" or "nahi" settles it; five farmers saying it rained are one event, not five.
let dial = null;                          // exotel.js callFarmer, set there (no import loop)
export const setDialer = (fn) => { dial = fn; };
const askedToday = new Map();              // number -> when they were last asked (ms)
const askGapMs = () => (Number(process.env.VILLAGE_ASK_GAP_MIN) || 1440) * 60e3;
const askedLately = (num) => Date.now() - (askedToday.get(num) ?? 0) < askGapMs();
const obsWaiting = new Map();              // number -> { obsId, until }
const VILLAGE_KM = 10;
async function askVillageFor(obs, exceptNum = null) {
  const near = [...phones.entries()]
    .filter(([num, e]) => num !== exceptNum && e.place?.lat != null && idOf(num) !== obs.farmerId && !askedLately(num))
    .map(([num, e]) => ({ num, e, km: haversineKm(obs.lat, obs.lon, e.place.lat, e.place.lon) }))
    .filter((x) => x.km <= VILLAGE_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 2);
  const what = { rain: 'abhi baarish ho rahi hai', hail: 'ole gire hain', flood: 'khet mein paani bhar gaya hai' }[obs.kind] ?? 'mausam kharab hai';
  const where = obs.village ?? 'Aapke paas';
  for (const { num } of near) {
    askedToday.set(num, Date.now());
    obsWaiting.set(num, { obsId: obs.id, until: Date.now() + 6 * 3600e3 });
    const out = dial ? await dial(num, { text: `Namaste! Meghnaad bol raha hoon. ${where} mein ek kisan ne bataya ki ${what}. Kya aapke yahan bhi? Haan ya nahi boliye.` }).catch(() => null) : null;
    if (dial && !out?.ok) console.log(`village call not placed: ${out?.error ?? 'no answer'}`);
    if (!out?.ok) sms(num, `MEGHNAAD: ${where} mein ek kisan ne bataya ki ${what}. Aapke yahan bhi? Jawab dein: 1 haan, 2 nahi.`);
  }
  return near.length;
}
setVillageAsker(askVillageFor);
const villageAsked = (num) => (obsWaiting.get(num)?.until ?? 0) > Date.now();
// On a call a yes is often more than one word ("haan, yahan bhi ho rahi hai").
const SAYS_YES = /^\s*(1|haan|han|haa|ha|yes|ji|hanji|bilkul|sahi)\b/iu;
const SAYS_NO = /^\s*(2|nahi|nahin|na|no|bilkul nahi)\b/iu;
function answerVillage(num, yes) {
  const w = obsWaiting.get(num);
  obsWaiting.delete(num);
  answerObservation(w.obsId, yes, idOf(num));
  return yes ? 'Shukriya! Aapki baat se gaon ki khabar pakki ho gayi.' : 'Shukriya, bataane ke liye. Main dhyan rakhunga.';
}
const YES = /^\s*(1|haan|han|ha|haa|yes|ji|hanji|હા|हाँ|हां)\s*[.!]?\s*$/iu;
const NO = /^\s*(2|nahi|nahin|na|no|nathi|ના|નથી|नहीं|ना)\s*[.!]?\s*$/iu;

// ---------- missed calls: 1, 2 or 3 within a minute make one report ----------
let groupMs = Number(process.env.PHONE_GROUP_MS) || 45_000;
export const setGroupMs = (ms) => { groupMs = ms; };
const groups = new Map();       // number -> { count, timer }

function finishGroup(num) {
  const g = groups.get(num);
  groups.delete(num);
  if (!g) return;
  clearTimeout(g.timer);
  const entry = phones.get(num);
  if (!entry) return;
  const calls = Math.min(3, g.count);
  // Asked to confirm a neighbour's report: the rings are the answer.
  if (confirming(num)) return answerConfirm(num, calls === 1);
  const L = SAY[entry.lang] ?? SAY.hi;
  const out = fileReport(num, entry, { missedCalls: calls });
  if (out.error) return sms(num, L.busy);
  const level = { 1: 'light', 2: 'heavy', 3: 'downpour' }[calls];
  sms(num, L.filed(entry.place.village, INTENSITY[entry.lang]?.[level] ?? INTENSITY.hi[level], out.report.rainMm));
  askNeighbours(out.saved, { except: num });
}

// The register reminder at most once in 10 minutes per number, so a stray caller isn't flooded with SMS.
const reminded = new Map();
function remind(num, lang) {
  const last = reminded.get(num) ?? 0;
  if (Date.now() - last < 10 * 60e3) return;
  reminded.set(num, Date.now());
  sms(num, (SAY[lang] ?? SAY.hi).register);
}

/** Sets a number's village from a place name; returns the place, or null if nothing matched. */
async function setPlace(num, query, lang) {
  const found = (await searchPlaces(query))[0];
  if (!found) return null;
  const place = { village: found.name, lat: found.lat, lon: found.lon, district: found.district ?? null, state: found.state ?? null };
  phones.set(num, { ...phones.get(num), place, lang, context: null, at: new Date().toISOString() });
  save();
  return { place, label: [found.name, found.district, found.state].filter(Boolean).join(', ') };
}

async function register(num, query, lang) {
  const L = SAY[lang] ?? SAY.hi;
  const set = await setPlace(num, query, lang);
  sms(num, set ? L.registered(set.label) : L.notFound(query.slice(0, 40)));
}

/**
 * A free-text message (an SMS, or what a caller said on the phone line): answered by the same brain as the
 * chat, on the caller's own village. Returns { text, intent, saved } and sends nothing; a filed rain report is
 * in `saved` (the caller asks the neighbours after replying, so the reply goes out first).
 */
async function replyTo(num, entry, text, channel = null, { quick = false, onSabha = null, lang: said = null, english = null } = {}) {
  const lang = said ?? (langOfText(text) === 'gu' ? 'gu-IN' : 'hi-IN');
  // Tamil, Kannada...: the fixed lines in English, which the phone line translates cleanly.
  const L = lang === 'en-IN' || !['hi-IN', 'gu-IN'].includes(lang) ? SAY.en : SAY[entry.lang] ?? SAY.hi;
  const farmerId = idOf(num);
  const r = await ask({ farmerId, text, english, lang, context: entry.context, place: entry.place, quick });
  entry.context = r.context ?? null;
  // "jila badalkar Jalandhar kar do": from now on this number's answers and reports are about the new place.
  // A new place (asked for, or said in passing): from now on this number's answers and reports are about it.
  if (r.newPlace) { entry.place = r.newPlace; if (r.intent === 'set_place') entry.context = null; save(); }
  phones.set(num, entry);
  if (r.intent === 'rain_report') {
    const out = fileReport(num, entry, { text, channel });
    if (out.error) return { text: L.busy, intent: r.intent };
    const heard = String(out.readBack ?? '').replace(/^(Maine suna|I heard):\s*/i, '').replace(/\.?\s*(Sahi hai|Is that right)\?$/i, '');
    const filed = channel === 'phone_call' ? L.filedCallText : L.filedText;
    const thanks = filed(entry.place.village, heard || `${out.report.rainMm ?? '?'} mm`);
    // "Do ghante baarish hui, ab gehun boun?": the report is taken, and the question is answered too (the Megh Sabha now
    // has this rain in it), not left hanging.
    if (r.question && channel === 'phone_call') {
      const s = await runSabha({ farmerId, crop: r.crop ?? 'groundnut', question: r.question, lang, place: entry.place });
      return { text: `${thanks} ${s.speech?.text ?? ''}`.trim(), intent: 'decision', saved: out.saved, via: r.via ?? null };
    }
    return { text: thanks, intent: r.intent, saved: out.saved, via: r.via ?? null };
  }
  const how = { via: r.via ?? null, subtype: r.subtype ?? null };
  // "Parso subah yaad dilana": the promise is kept (reminders.js calls back when it is due).
  if (r.intent === 'remind' && r.reminder && channel === 'phone_call') {
    const item = schedule({ num, at: r.reminder.at, what: r.reminder.what, lang });
    return { text: `MEGHNAAD: ${r.speech?.text ?? ''}`, intent: r.intent, reminder: item ? { ...r.reminder, id: item.id } : null, ...how };
  }
  // "theek hai", "dhanyavaad": a polite close, never the SMS instructions.
  if (r.intent === 'done') return BYE.test(text) || BYE.test(english ?? '') ? { text: L.bye, intent: r.intent, bye: true, ...how } : { text: L.done, intent: r.intent, ...how };
  if (r.intent === 'decision') {
    // Only a clear sowing question goes to the Megh Sabha; an AI guess with no crop asks which crop first.
    if (r.via === 'llm' && !r.crop) return { text: L.whichCrop, intent: 'clarify', ...how };
    onSabha?.();
    const s = await runSabha({ farmerId, crop: r.crop ?? 'groundnut', question: r.question ?? 'sow', lang, place: entry.place });
    // "Wait 3 days": MEGHNAAD will call back then, without being asked (an agent keeps track, the farmer doesn't have to).
    const wait = s.referee?.advice === 'wait' && s.referee.waitDays >= 1 && s.referee.waitDays <= 14 && channel === 'phone_call' ? s.referee.waitDays : null;
    if (wait) {
      const w = { days: wait, hour: 8 };
      const ist = new Date(Date.now() + 5.5 * 3600e3);
      const at = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + wait, 8, 0) - 5.5 * 3600e3).toISOString();
      const item = schedule({ num, at, what: r.question === 'sow' ? `${r.crop ?? 'groundnut'} buvai` : r.question, lang, why: 'sabha_wait' });
      const promise = lang === 'en-IN' ? `I will call you ${whenLabel(w, 'en')} to check again.`
        : ['hi-IN', 'gu-IN'].includes(lang) ? `Main ${whenLabel(w)} aapko call karke phir bataunga.`
        : await fromEnglish(`I will call you ${whenLabel(w, 'en')} to check again.`, lang);
      return { text: `MEGHNAAD: ${s.speech?.text ?? ''} ${promise}`, intent: r.intent, reminder: item ? { at, days: wait, hour: 8, id: item.id, what: item.what } : null, ...how };
    }
    return { text: `MEGHNAAD: ${s.speech?.text ?? ''}`, intent: r.intent, ...how };
  }
  if (r.speech?.text) return { text: `MEGHNAAD: ${r.speech.text}`, intent: r.intent, ...how };
  return { text: L.register, intent: r.intent, ...how };
}

async function answer(num, entry, text) {
  if (villageAsked(num) && (SAYS_YES.test(text) || SAYS_NO.test(text))) { sms(num, `MEGHNAAD: ${answerVillage(num, SAYS_YES.test(text))}`); return; }
  const out = await replyTo(num, entry, text);
  sms(num, out.text);
  if (out.saved?.rainMm > 0) askNeighbours(out.saved, { except: num });
}

// ---------- a real phone line (Exotel, lib/exotel.js): the caller hears the answer instead of an SMS ----------
// "mera gaon Rajkot hai", "मेरा गाँव चितल है", "gaon Chital": a village, not "gaon mein baarish hui".
const SPOKEN_PLACE = /^(?:mera|meraa|hamara|hamaara|my|मेरा|हमारा|મારું)\s+(?:gaon|gaanv|gaam|village|गाँव|गांव|ગામ)\s+(?:ka naam\s+|का नाम\s+|is\s+|name is\s+)?(.{2,40}?)\s*(?:hai|है|che|છે)?\s*[.!।]?$/iu;
const NOT_A_PLACE = /^(?:mein|me|main|में|માં|ma)(?:\s|$)|baarish|barish|बारिश|વરસાદ|pani|पानी/iu;

/** The caller on a phone line: an unknown number is registered on the line's default place. Null if no number. */
export function lineCaller(from, place) {
  const num = cleanNumber(from);
  if (!num) return null;
  let entry = phones.get(num);
  if (!entry && place) {
    entry = { place, lang: 'hi', context: null, at: new Date().toISOString(), line: true };
    phones.set(num, entry);
    save();
  }
  return entry ? { num, entry } : null;
}

/** Keys 1, 2 or 3 on a call: light, heavy or very heavy rain (or yes / no while confirming a neighbour). */
export function lineKey(num, digit) {
  const entry = phones.get(num);
  const n = Number(digit);
  if (!entry || ![1, 2, 3].includes(n)) return null;
  if (confirming(num) && n <= 2) return { text: answerConfirm(num, n === 1, { quiet: true }), action: 'confirmed' };
  const L = SAY[entry.lang] ?? SAY.hi;
  const out = fileReport(num, entry, { missedCalls: n, channel: 'phone_call' });
  if (out.error) return { text: L.busy, action: 'busy' };
  const level = { 1: 'light', 2: 'heavy', 3: 'downpour' }[n];
  askNeighbours(out.saved, { except: num });
  return { text: L.filedCall(entry.place.village, INTENSITY[entry.lang]?.[level] ?? INTENSITY.hi[level], out.report.rainMm), action: 'report', saved: out.saved };
}

/** What a caller said (already turned into text): a village to set, a yes / no, a report or a question. */
export async function lineText(num, said, opts = {}) {
  const entry = phones.get(num);
  const text = String(said ?? '').trim().slice(0, 500);
  if (!entry || !text) return null;
  if (villageAsked(num) && (SAYS_YES.test(text) || SAYS_NO.test(text))) return { text: answerVillage(num, SAYS_YES.test(text)), intent: 'greet', action: 'confirmed' };
  if (confirming(num) && (SAYS_YES.test(text) || SAYS_NO.test(text))) return { text: answerConfirm(num, SAYS_YES.test(text), { quiet: true }), intent: 'greet', action: 'confirmed' };
  const named = text.match(SPOKEN_PLACE) ?? text.match(REGISTER);
  if (named && !NOT_A_PLACE.test(named[1])) {
    const set = await setPlace(num, named[1].trim(), langOfText(text));
    return set
      ? { text: `MEGHNAAD: aapka gaon ${set.label} darj. Ab baarish ki khabar ya sawaal boliye.`, action: 'register' }
      : { text: `MEGHNAAD: "${named[1].trim().slice(0, 40)}" nahi mila. Paas ke bade gaon ya taluka ka naam boliye.`, action: 'register' };
  }
  const out = await replyTo(num, entry, text, 'phone_call', { quick: true, ...opts });
  if (out.saved?.rainMm > 0) askNeighbours(out.saved, { except: num });
  return { ...out, action: 'answered' };
}

/**
 * One event from the bridge phone: { from, kind: 'missed' | 'sms', text? }. Returns what was done (no numbers).
 */
export async function inbound({ from, kind, text = '' } = {}) {
  const num = cleanNumber(from);
  if (!num) return { error: 'from must be a phone number', status: 400 };
  const entry = phones.get(num);
  if (kind === 'missed') {
    if (!entry) { remind(num, 'hi'); return { ok: true, action: 'asked_to_register' }; }
    const g = groups.get(num) ?? { count: 0, timer: null };
    g.count += 1;
    clearTimeout(g.timer);
    groups.set(num, g);
    if (g.count >= 3) finishGroup(num);
    else g.timer = setTimeout(() => finishGroup(num), groupMs);
    return { ok: true, action: 'missed_call', count: Math.min(3, g.count) };
  }
  if (kind === 'sms') {
    const body = String(text).trim().slice(0, 500);
    if (!body) return { ok: true, action: 'empty' };
    const lang = langOfText(body);
    // "haan" / "nahi" (or 1 / 2) while asked to confirm a neighbour's report.
    if (entry && confirming(num) && (YES.test(body) || NO.test(body))) { answerConfirm(num, YES.test(body)); return { ok: true, action: 'confirmed' }; }
    const reg = body.match(REGISTER);
    if (reg) { await register(num, reg[1].trim(), lang); return { ok: true, action: 'register' }; }
    if (!entry) { remind(num, lang); return { ok: true, action: 'asked_to_register' }; }
    await answer(num, entry, body);
    return { ok: true, action: 'answered' };
  }
  return { error: "kind must be 'missed' or 'sms'", status: 400 };
}

/** Counts only: how many phones are registered, and how many replies wait to be sent. */
export const phoneStatus = () => ({ enabled: bridgeEnabled(), registered: phones.size, waitingSms: outbox.length, groupSeconds: groupMs / 1000 });

/** For tests: forget everything. */
export function resetPhones() {
  phones.clear(); groups.forEach((g) => clearTimeout(g.timer)); groups.clear(); outbox = []; reminded.clear(); recent.clear(); recentAll = []; waiting.clear();
}
