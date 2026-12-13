// What farmers mention in passing on a call or in the app ("yahan abhi tez baarish ho rahi hai", "kal ole gire", "khet
// mein paani bhar gaya", "keede lag gaye"), noted in the background while the question is answered, and checked:
//   model     the rain the forecast model has for that place and day (Open-Meteo, its past days)
//   nearby    other farmers' reports and observations within 15 km in the last 6 hours
//   record    how often this farmer's earlier observations held up
// A checked observation of rain, hail or a flood joins the rain map (reports.js) as heard on a call. One still unclear
// is put to one or two other registered farmers in the same village (phone.js), whose "haan" or "nahi" settles it.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { forecast } from './live.js';
import { addReport, realReports } from './reports.js';
import { broadcast } from './events.js';
import { parseReport } from '../parser/index.js';
import { haversineKm } from './data.js';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.OBSERVATIONS_FILE ?? join(SERVER_DIR, 'state', 'observations.json');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';
let list = [];
if (persist && existsSync(FILE)) { try { list = JSON.parse(readFileSync(FILE, 'utf8')); } catch { list = []; } }
let timer = null;
const save = () => { if (!persist || timer) return; timer = setTimeout(() => { timer = null; try { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, JSON.stringify(list.slice(-3000))); } catch (e) { console.error('observations not saved:', e.message); } }, 500); };

// ---------- what was said ----------
const RAIN = /\b(baarish|barish|baris|barsaat|barsat|varsad|varsaad|rain\w*|boondabandi|bundabandi|jhadi|pani gir\w*|paani gir\w*)\b/;
const NOW = /\b(ho rahi|ho raha|ho rhi|pad rahi|pad raha|gir rahi|gir raha|baras rahi|baras raha|chal rahi|aa rahi|raining|is raining|it's raining|its raining)\b/;
const PAST = /\b(hui|hua|huyi|hu[iy]i|padi|pada|pade|giri|gira|gire|gir gaye|pad gaye|barsi|barsa|barse|rained|aayi|aai|thi|fell)\b/;
const FUTURE = /\b(hogi|hoga|hongi|honge|will|aayegi|aayega|padegi|padega|forecast|chance|sambhavna)\b/;
const NORAIN = /\b(baarish nahi|barish nahi|baarish nahin|nahi hui baarish|sookha|sukha pad|no rain|dry spell|varsad nathi)\b/;
const HAIL = /\b(ole|ola|olay|olle|hail\w*|gara|gare|olavrushti)\b/;
const FLOOD = /\b(baadh|badh|flood\w*|paani bhar|pani bhar|jal ?bharav|waterlogg\w*|khet mein paani|khet me pani|pani bhara)\b/;
const PEST = /\b(keeda|keede|kida|kide|sundi|illi|pest\w*|insect\w*|tiddi|locust\w*|mahu|maahu)\b/;

/** What a sentence says about the weather or the field right now (or earlier today/yesterday), or null. */
export function noticeIn(text) {
  const t = String(text ?? '').toLowerCase();
  if (!t.trim()) return null;
  const yesterday = /\b(kal|yesterday|kal raat)\b/.test(t) && !NOW.test(t);
  const when = NOW.test(t) ? 'now' : yesterday ? 'yesterday' : 'today';
  // a question about coming weather ("kal baarish hogi?") says nothing about the field
  if (FUTURE.test(t) && !NOW.test(t) && !PAST.test(t)) return null;
  if (HAIL.test(t) && (NOW.test(t) || PAST.test(t))) return { kind: 'hail', when };
  if (FLOOD.test(t)) return { kind: 'flood', when };
  if (NORAIN.test(t)) return { kind: 'no_rain', when: 'today' };
  if (RAIN.test(t) && (NOW.test(t) || PAST.test(t))) {
    const mm = parseReport({ text: t, lang: 'hi-IN' }).report?.rainMm;
    return { kind: 'rain', when, rainMm: Number.isFinite(mm) && mm > 0 ? mm : null };
  }
  if (PEST.test(t)) return { kind: 'pest', when: 'today' };
  return null;
}

// ---------- noting, checking, settling ----------
let askVillage = null;                    // phone.js: asks one or two other farmers in the same village
export const setVillageAsker = (fn) => { askVillage = fn; };
const day = (when) => new Date(Date.now() + 5.5 * 3600e3 - (when === 'yesterday' ? 86400e3 : 0)).toISOString().slice(0, 10);
const shown = ({ num, ...o }) => o;      // the number stays on the server

/**
 * Notes what a farmer mentioned in passing (never asks them anything about it). Returns the observation, or null when
 * the sentence holds none or the same was noted from them in the last two hours.
 */
export function noteObservation({ farmerId, num = null, text, place }) {
  const n = noticeIn(text);
  if (!n || !place || place.lat == null) return null;
  const recent = list.find((o) => o.farmerId === farmerId && o.kind === n.kind && Date.now() - Date.parse(o.at) < (Number(process.env.OBS_REPEAT_MIN) || 120) * 60e3);
  if (recent) return null;
  const obs = { id: `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, farmerId, num, ...n,
    village: place.village ?? null, district: place.district ?? null, state: place.state ?? null, lat: place.lat, lon: place.lon,
    said: String(text).slice(0, 160), at: new Date().toISOString(), status: 'checking', score: null, checks: {}, answers: [] };
  list.push(obs);
  if (list.length > 3000) list.shift();
  save();
  broadcast('observation', shown(obs));
  verify(obs).catch((e) => console.error('observation check:', e.message));
  return obs;
}

async function modelScore(o) {
  if (o.kind === 'pest') return { score: 0.5, mm: null };
  const fc = await Promise.race([forecast(o.lat, o.lon), new Promise((r) => setTimeout(() => r(null), 4000))]);
  const d = fc?.daily;
  const i = d?.time?.indexOf(day(o.when)) ?? -1;
  const mm = i >= 0 ? Number(d.precipitation_sum?.[i] ?? 0) : null;
  if (mm == null) return { score: 0.5, mm: null };
  if (o.kind === 'no_rain') return { score: mm < 0.5 ? 1 : 0.3, mm };
  if (o.kind === 'rain') return { score: mm >= 1 ? 1 : mm >= 0.2 ? 0.6 : 0.25, mm };
  return { score: mm >= 10 ? 0.9 : mm >= 2 ? 0.6 : 0.3, mm };        // hail, flood: a real storm shows in the model
}

function nearbyScore(o) {
  const since = Date.now() - 6 * 3600e3;
  const wet = (k) => ['rain', 'hail', 'flood'].includes(k);
  const close = (x) => x.lat != null && haversineKm(o.lat, o.lon, x.lat, x.lon) <= 15;
  const others = list.filter((x) => x.id !== o.id && x.farmerId !== o.farmerId && Date.parse(x.at) >= since && close(x));
  const reports = realReports({ days: 1 }).filter((r) => r.farmerId !== o.farmerId && Date.parse(r.ts ?? 0) >= since && close(r));
  const agree = others.filter((x) => (wet(x.kind) === wet(o.kind) && o.kind !== 'pest') || x.kind === o.kind).length
    + reports.filter((r) => (r.rainMm > 0) === wet(o.kind)).length;
  const against = others.filter((x) => o.kind !== 'pest' && x.kind !== 'pest' && wet(x.kind) !== wet(o.kind)).length
    + reports.filter((r) => (r.rainMm > 0) !== wet(o.kind) && o.kind !== 'pest').length;
  return { score: agree ? 1 : against ? 0 : 0.5, agree, against };
}

function recordScore(o) {
  const past = list.filter((x) => x.farmerId === o.farmerId && x.id !== o.id && ['confirmed', 'doubtful'].includes(x.status));
  if (!past.length) return { score: 0.5, past: 0 };
  return { score: past.filter((x) => x.status === 'confirmed').length / past.length, past: past.length };
}

function settle(o, status) {
  o.status = status;
  if (status === 'confirmed' && ['rain', 'hail', 'flood'].includes(o.kind) && !o.reportId) {
    // On the rain map as a farmer's report heard on a call (its own trust: checked, not asked).
    const saved = addReport({ farmerId: o.farmerId, date: day(o.when), village: o.village, lat: o.lat, lon: o.lon,
      rainMm: o.kind === 'rain' ? o.rainMm : null, event: o.kind === 'rain' ? null : o.kind, trust: Math.min(0.9, o.score ?? 0.7),
      provisional: o.rainMm == null, flags: [], source: 'field', channel: 'heard_on_call', heard: true });
    o.reportId = saved.id;
    broadcast('report', saved);
  }
  save();
  broadcast('observation', shown(o));
}

/** The three checks, then: on the map, put to the village, or left as doubtful. */
export async function verify(o) {
  const model = await modelScore(o);
  const nearby = nearbyScore(o);
  const record = recordScore(o);
  o.checks = { modelMm: model.mm, model: model.score, nearbyAgree: nearby.agree, nearbyAgainst: nearby.against, record: record.score };
  o.score = Math.round((0.5 * model.score + 0.3 * nearby.score + 0.2 * record.score) * 100) / 100;
  const status = o.score >= 0.65 ? 'confirmed' : o.score <= 0.3 ? 'doubtful' : 'checking';
  if (status === 'checking' && ['rain', 'hail', 'flood'].includes(o.kind) && askVillage) {
    o.asked = await askVillage(shown(o), o.num).catch(() => 0);
  }
  settle(o, status);
  return o;
}

/** A neighbour's "haan" or "nahi" about an observation in their village. */
export function answerObservation(id, yes, by) {
  const o = list.find((x) => x.id === id);
  if (!o) return null;
  o.answers.push({ by, yes, at: new Date().toISOString() });
  const yeses = o.answers.filter((a) => a.yes).length;
  const nos = o.answers.length - yeses;
  settle(o, yeses > nos ? 'confirmed' : nos > yeses && nos >= 1 ? 'doubtful' : o.status);
  return shown(o);
}

/** For the console and the big screen: what was heard, where, and how it was checked (no numbers). */
export const listObservations = (n = 50) => list.slice(-n).reverse().map(shown);
/** For tests. */
export function resetObservations() { list = []; }
