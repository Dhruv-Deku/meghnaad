// Keypad phones: missed calls and SMS, through an Android phone with a SIM (docs/PHONE-BRIDGE.md).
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
    busy: 'MEGHNAAD: ek minute mein bahut khabrein aayi. Thodi der baad bhejiye.',
    confirmAsk: (v) => `MEGHNAAD: ${v} ke paas baarish ki khabar aayi. Aapke yahan bhi hui? 2 minute mein missed call: 1 baar = haan, 2 baar = nahi.`,
    confirmed: (yes) => `MEGHNAAD: dhanyavaad, aapka jawab darj (${yes ? 'haan' : 'nahi'}). Aap gaon ke baarish-saathi hain.`,
  },
  gu: {
    register: 'MEGHNAAD: પહેલાં તમારું ગામ મોકલો, જેમ કે: ગામ ચિતલ',
    registered: (p) => `MEGHNAAD: ${p} નોંધ્યું. વરસાદ પછી મિસ્ડ કૉલ આપો: 1 વાર હળવો, 2 વાર જોરદાર, 3 વાર મુશળધાર. સવાલ SMS કરો, જેમ કે: કાલે વરસાદ આવશે?`,
    notFound: (q) => `MEGHNAAD: "${q}" મળ્યું નહીં. નજીકના મોટા ગામ કે તાલુકાનું નામ મોકલો: ગામ <નામ>`,
    filed: (v, i, mm) => `MEGHNAAD: ${v} માં ${i} વરસાદ નોંધ્યો (આશરે ${mm} mm, અંદાજ). આભાર! સલાહ માટે SMS: મગફળી વાવું?`,
    filedText: (v, what) => `MEGHNAAD: ${v} ની વાત નોંધી: ${what}. આભાર! ખોટું હોય તો નવો SMS મોકલો.`,
    busy: 'MEGHNAAD: એક મિનિટમાં ઘણા સંદેશ આવ્યા. થોડી વાર પછી મોકલો.',
    confirmAsk: (v) => `MEGHNAAD: ${v} પાસે વરસાદના સમાચાર આવ્યા. તમારે ત્યાં પણ પડ્યો? 2 મિનિટમાં મિસ્ડ કૉલ: 1 વાર = હા, 2 વાર = ના.`,
    confirmed: (yes) => `MEGHNAAD: આભાર, તમારો જવાબ નોંધ્યો (${yes ? 'હા' : 'ના'}). તમે ગામના વરસાદ-સાથી છો.`,
  },
};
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

function fileReport(num, entry, { text = '', missedCalls = null }) {
  const id = idOf(num);
  if (overLimit(id)) return { error: 'busy' };
  const { report, readBack } = parseReport({ text, missedCalls, lang: 'hi-IN' });
  const p = entry.place;
  const day = todayIST();
  const check = neighbourCheck(p.lat, p.lon, report.rainMm, day);
  const saved = addReport({ farmerId: id, date: day, village: p.village, lat: p.lat, lon: p.lon, rainMm: report.rainMm,
    trust: report.flags.length ? 0.05 : check.trust, provisional: report.provisional, flags: report.flags,
    source: 'field', lang: entry.lang === 'gu' ? 'gu-IN' : 'hi-IN', channel: missedCalls ? 'missed_call' : 'sms' });
  broadcast('report', saved);
  return { report, readBack, saved };
}

// ---------- neighbours confirm: "did it rain at yours too?" ----------
// A new real report asks up to 3 registered phones within 15 km. For the next 2 minutes their missed calls are an
// answer, not a report: 1 ring = yes, 2 = no (or an SMS "haan" / "nahi"). A yes turns the report green on the map.
const NEIGHBOUR_KM = 15;
let confirmMs = Number(process.env.PHONE_CONFIRM_MS) || 120_000;
export const setConfirmMs = (ms) => { confirmMs = ms; };
const waiting = new Map();      // number -> { reportId, until }

/** Ask the nearest registered phones to confirm a new report. Returns how many were asked. */
export function askNeighbours(report, { except = null } = {}) {
  if (!report?.id || report.lat == null || report.simulated) return 0;
  const near = [...phones.entries()]
    .filter(([num, e]) => num !== except && e.place?.lat != null && idOf(num) !== report.farmerId)
    .map(([num, e]) => ({ num, e, km: haversineKm(report.lat, report.lon, e.place.lat, e.place.lon) }))
    .filter((x) => x.km <= NEIGHBOUR_KM && !(waiting.get(x.num)?.until > Date.now()))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
  for (const { num, e } of near) {
    waiting.set(num, { reportId: report.id, until: Date.now() + confirmMs });
    sms(num, (SAY[e.lang] ?? SAY.hi).confirmAsk(report.village));
  }
  return near.length;
}

function answerConfirm(num, yes) {
  const w = waiting.get(num);
  waiting.delete(num);
  const r = confirmReport(w.reportId, yes, idOf(num));
  if (r) broadcast('report', r);
  sms(num, (SAY[phones.get(num)?.lang] ?? SAY.hi).confirmed(yes));
}
const confirming = (num) => (waiting.get(num)?.until ?? 0) > Date.now();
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

async function register(num, query, lang) {
  const L = SAY[lang] ?? SAY.hi;
  const found = (await searchPlaces(query))[0];
  if (!found) return sms(num, L.notFound(query.slice(0, 40)));
  const place = { village: found.name, lat: found.lat, lon: found.lon, district: found.district ?? null, state: found.state ?? null };
  phones.set(num, { place, lang, context: null, at: new Date().toISOString() });
  save();
  sms(num, L.registered([found.name, found.district, found.state].filter(Boolean).join(', ')));
}

/** A free-text SMS: answered by the same brain as the chat, on the caller's own village. */
async function answer(num, entry, text) {
  const L = SAY[entry.lang] ?? SAY.hi;
  const lang = langOfText(text) === 'gu' ? 'gu-IN' : 'hi-IN';
  const farmerId = idOf(num);
  const r = await ask({ farmerId, text, lang, context: entry.context, place: entry.place });
  entry.context = r.context ?? null;
  phones.set(num, entry);
  if (r.intent === 'rain_report') {
    const out = fileReport(num, entry, { text });
    if (out.error) return sms(num, L.busy);
    const heard = String(out.readBack ?? '').replace(/^(Maine suna|I heard):\s*/i, '').replace(/\.?\s*(Sahi hai|Is that right)\?$/i, '');
    sms(num, L.filedText(entry.place.village, heard || `${out.report.rainMm ?? '?'} mm`));
    if (out.report.rainMm > 0) askNeighbours(out.saved, { except: num });
    return undefined;
  }
  if (r.intent === 'decision') {
    const s = await runSabha({ farmerId, crop: r.crop ?? 'groundnut', question: r.question ?? 'sow', lang, place: entry.place });
    return sms(num, `MEGHNAAD: ${s.speech?.text ?? ''}`);
  }
  if (r.speech?.text) return sms(num, `MEGHNAAD: ${r.speech.text}`);
  return sms(num, L.register);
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
