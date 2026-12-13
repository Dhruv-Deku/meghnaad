// All /api endpoints. Shapes follow docs/TEAM-GUIDE.md section 9 (the team contract),
// plus an optional `date` so the same flow can replay a real past monsoon day.
import express, { Router } from 'express';
import { cache, farmer } from '../lib/data.js';
import { findVillageInText } from '../lib/villages.js';
import { reportsFor, addReport, neighbourCheck, realReports } from '../lib/reports.js';
import { todayIST } from '../lib/live.js';
import { addDays } from '../lib/calendar.js';
import { parseReport, mergeLLMFields, LLM_PARSE_PROMPT } from '../parser/index.js';
import { askLLM, extractJson, llmEnabled, llmQuota } from '../lib/llm.js';
import { speechToText, textToSpeech, quota, sarvamEnabled, sarvamKey, translate, VOICE_LANGS, ALL_LANGS } from '../lib/sarvam.js';
import { toEnglish, fromEnglish, speaksNatively, canTranslate, knownLang } from '../lib/lang.js';
import { phrase } from '../agents/phrase.js';
import { runSabha } from '../agents/index.js';
import { timeMachine } from './timemachine.js';
import { scoreboard } from '../lib/scoreboard.js';
import { facts } from '../lib/facts.js';
import { accuracy } from '../lib/accuracy.js';
import { cropCalendar } from '../lib/seedsay.js';
import { ask, asks, cleanPlace, searchPlaces } from '../lib/ask.js';
import { nearestPlace } from '../lib/villages-india.js';
import { lightningAt } from '../lib/lightning.js';
import { soilMoistureAt } from '../lib/soilmoisture.js';
import { imergAt } from '../lib/imerg.js';
import { villageFacts } from '../lib/villages.js';
import { searchVillages, searchAll, statesAvailable, osmStates } from '../lib/villages-india.js';
import { subscribe, broadcast } from '../lib/events.js';
import { currentVote, openVote, castVote, revealVote, closeVote } from '../lib/vote.js';
import { rainingNow } from '../lib/rainingnow.js';
import { seedCost } from '../lib/seedcost.js';
import { schemeList, mandiAnswer, photoDiagnosis, PHOTO_TYPES } from '../lib/sidedesk.js';
import { bridgeEnabled, bridgeKeyOk, inbound, pendingSms, ackSms, phoneStatus, askNeighbours } from '../lib/phone.js';
import { saveRun, listRuns } from '../lib/speechtest.js';
import { lineTurns } from '../lib/linestream.js';
import { callFarmer, dialReady } from '../lib/exotel.js';
import { listReminders } from '../lib/reminders.js';
import { listObservations } from '../lib/observations.js';
import { lineEnabled, hookKeyOk, greet, pressed, said, speakPrompt, answerCall, voiceMessage, audioFile, lineStatus } from '../lib/exotel.js';

export const api = Router();

const keys = () => ({ sarvam: sarvamEnabled(), llm: Boolean(process.env.LLM_API_KEY) });
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Ready-made demo stories. "monsoon-2015" replays the real June 2015 Amreli rain; "live"
// asks today's real question with today's real forecast.
const scenarios = () => [
  { id: 'monsoon-2015', label: 'Monsoon replay: Amreli, 25 June 2015 (no forecast archive; 27 dry days followed)', date: '2015-06-25', crop: 'groundnut', question: 'sow', mode: 'replay' },
  { id: 'premonsoon-2025', label: 'Replay: pre-monsoon rain, 22 May 2025 (forecasts got it wrong)', date: '2025-05-22', crop: 'groundnut', question: 'sow', mode: 'replay' },
  { id: 'live', label: `Live today: ${todayIST()}`, date: todayIST(), crop: 'jeera', question: 'sow', mode: 'live' },
];

api.get('/config', (_req, res) => res.json({ ...keys(), today: todayIST(), scenarios: scenarios(),
  // The bridge phone's number, shown on the big screen for missed-call reports (only while the bridge is on).
  phoneNumber: (lineEnabled() && process.env.PHONE_LINE_NUMBER) || (bridgeEnabled() && process.env.PHONE_BRIDGE_NUMBER) || null,
  // A real phone line answers by voice (call and speak); the bridge phone only counts missed calls.
  phoneLine: Boolean(lineEnabled() && process.env.PHONE_LINE_NUMBER),
  sarvamQuota: sarvamEnabled() ? { ...quota(), key: sarvamKey() } : null, llmModel: llmEnabled() ? (process.env.LLM_MODEL || 'muse-spark-1.3') : null, llmQuota: llmEnabled() ? llmQuota() : null,
  // Every language Sarvam hears and translates; `voice` where it can also speak. Without Sarvam but with the LLM,
  // the 11 languages the browser can hear (the LLM translates); with neither, the three the rules read directly.
  languages: (sarvamEnabled() ? ALL_LANGS : llmEnabled() ? VOICE_LANGS : ['hi-IN', 'gu-IN', 'en-IN']).map((code) => ({ code, voice: !sarvamEnabled() || VOICE_LANGS.includes(code) })) }));

// Reports from real phones (a farmer in the field, a judge in the hall) are tagged with their source and
// limited per phone, and overall, so a QR code on a big screen can't flood the map.
const SOURCES = ['field', 'judge'];
const sent = new Map();          // phone id -> times of its last reports
let sentAll = [];
function overLimit(device) {
  const now = Date.now();
  sentAll = sentAll.filter((t) => now - t < 60e3);
  const mine = (sent.get(device) ?? []).filter((t) => now - t < 60e3);
  if (mine.length >= 5 || sentAll.length >= 120) return true;
  sent.set(device, [...mine, now]);
  sentAll.push(now);
  if (sent.size > 5000) sent.delete(sent.keys().next().value);
  return false;
}

api.post('/report', async (req, res) => {
  const { farmerId = 'ramesh', text = '', missedCalls = null, lang, date, place: chosen, source = null, device = null } = req.body ?? {};
  if (typeof text !== 'string' || text.length > 1000) return res.status(400).json({ error: 'text must be a string under 1000 characters' });
  if (source != null && !SOURCES.includes(source)) return res.status(400).json({ error: `source must be one of ${SOURCES.join(', ')}` });
  if (source && (typeof device !== 'string' || !/^[\w-]{6,64}$/.test(device))) return res.status(400).json({ error: 'device must be an id of 6-64 letters, digits, _ or -' });
  if (source && date != null) return res.status(400).json({ error: 'field and judge reports are always for today' });
  if (source && overLimit(device)) return res.status(429).json({ error: 'too many reports from this phone; wait a minute' });
  if (date != null && !DATE.test(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  const f = farmer(farmerId);
  const calls = missedCalls == null ? null : Number(missedCalls);
  if (calls != null && ![1, 2, 3].includes(calls)) return res.status(400).json({ error: 'missedCalls must be 1, 2 or 3' });

  const day = date ?? todayIST();
  // Tamil, Bengali, Urdu...: the parser reads Sarvam's English translation; the read-back goes back translated.
  const callLang = lang ?? f.lang;
  const heard = await toEnglish(text, callLang);
  const viaEnglish = !speaksNatively(callLang) && canTranslate(callLang);
  const parseLang = speaksNatively(callLang) ? callLang : viaEnglish ? 'en-IN' : 'hi-IN';
  let { report, readBack, clarify } = parseReport({ text: heard, missedCalls: calls, lang: parseLang });
  // Messy sentence the rules couldn't fully read: ask the LLM for the missing fields only (optional, 8 s cap).
  if (heard.trim() && report.confidence < 0.5 && llmEnabled()) {
    const fields = extractJson(await askLLM({ system: LLM_PARSE_PROMPT, user: heard, timeoutMs: 8000 }));
    const merged = mergeLLMFields(report, fields, parseLang);
    if (merged) ({ report, readBack, clarify } = merged);
  }
  if (viaEnglish) [readBack, clarify] = await Promise.all([fromEnglish(readBack, callLang), fromEnglish(clarify, callLang)]);
  report.original = text;
  if (heard !== text) report.understood = heard;
  // A village named in the sentence, else the farmer's chosen place (search or GPS), else the demo village.
  const own = day >= addDays(todayIST(), -1) ? cleanPlace(chosen) : null;   // replays stay on the demo village
  const place = findVillageInText(heard) ?? (own ? { ...own, candidates: [] } : { village: f.village, lat: f.lat, lon: f.lon, candidates: [] });
  const check = neighbourCheck(place.lat, place.lon, report.rainMm, day);
  const trust = report.flags.length ? 0.05 : check.trust;

  const saved = addReport({ farmerId: source ? source : f.id, date: day, village: place.village, lat: place.lat, lon: place.lon,
    rainMm: report.rainMm, trust, provisional: report.provisional, flags: report.flags, ...(source ? { source, lang: callLang } : {}) });
  Object.assign(report, { id: saved.id, date: day, village: place.village, lat: place.lat, lon: place.lon, villageCandidates: place.candidates,
    villageFacts: villageFacts(place.village), lightning: lightningAt(place.lat, place.lon) });
  broadcast('report', saved);
  // A real report from a phone in the field or the hall asks the nearest registered keypad phones to confirm it.
  if (source && report.rainMm > 0) askNeighbours(saved);
  res.json({ report, readBack, clarify, crowd: check });
});

// Keypad phones, through the Android bridge phone (docs/PHONE-BRIDGE.md). Every call needs the shared
// X-Bridge-Key; without PHONE_BRIDGE_KEY in .env the bridge is off (501).
const bridge = (req, res, next) => {
  if (!bridgeEnabled()) return res.status(501).json({ error: 'phone bridge off: set PHONE_BRIDGE_KEY' });
  if (!bridgeKeyOk(req.get('x-bridge-key'))) return res.status(401).json({ error: 'wrong bridge key' });
  next();
};
api.get('/phone/status', (_req, res) => res.json(phoneStatus()));
api.post('/phone/inbound', bridge, async (req, res, next) => {
  try {
    const out = await inbound(req.body ?? {});
    if (out.error) return res.status(out.status ?? 400).json({ error: out.error });
    res.json(out);
  } catch (e) { next(e); }
});
api.get('/phone/outbox', bridge, (_req, res) => res.json(pendingSms()));
api.post('/phone/outbox/ack', bridge, (req, res) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || ids.some((i) => typeof i !== 'string')) return res.status(400).json({ error: 'ids must be a list of outbox ids' });
  res.json(ackSms(ids));
});

// Keypad phones on a real phone line (Exotel, docs/PHONE-LINE.md). Exotel cannot send a header, so the hook
// key is part of every hook URL; without EXOTEL_HOOK_KEY in .env the line is off (501). Greeting hooks answer
// text/plain (exactly, no charset) with a WAV URL or the text to read; Passthru hooks answer by status code.
const line = (req, res, next) => {
  if (!lineEnabled()) return res.status(501).json({ error: 'phone line off: set EXOTEL_HOOK_KEY' });
  if (!hookKeyOk(req.params.key)) return res.status(401).json({ error: 'wrong hook key' });
  next();
};
const hookParams = (req) => ({ ...req.query, ...(req.body && typeof req.body === 'object' ? req.body : {}) });
const hookBase = (req) => `${(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '')}/api/phone/exotel/${req.params.key}`;
const plain = (res, body) => { res.setHeader('Content-Type', 'text/plain'); res.setHeader('Cache-Control', 'no-store'); res.end(body); };
const greeting = (fn) => async (req, res, next) => {
  try { plain(res, await fn(hookParams(req), hookBase(req))); } catch (e) { next(e); }
};
const form = express.urlencoded({ extended: false, limit: '64kb' });
api.get('/phone/exotel/status', (_req, res) => res.json(lineStatus()));
// The private call log (what was heard, how it was understood, how long it took): only with the hook key.
api.get('/phone/exotel/:key/turns', line, (_req, res) => res.json({ turns: lineTurns() }));
// MEGHNAAD calls a farmer: a rain alert for their place, then a live conversation. The number goes in the body, never the URL.
api.get('/phone/exotel/:key/alert', line, (_req, res) => res.json({ ready: dialReady() }));
api.post('/phone/exotel/:key/alert', line, async (req, res, next) => {
  try { const out = await callFarmer(req.body?.to, { text: req.body?.text ?? null }); res.status(out.status).json(out); } catch (e) { next(e); }
});
// What farmers mentioned in passing, and how it was checked (no numbers).
api.get('/observations', (_req, res) => res.json({ observations: listObservations() }));
// The call-backs MEGHNAAD promised (when, and why; never the number).
api.get('/phone/exotel/:key/reminders', line, (_req, res) => res.json({ reminders: listReminders() }));
api.get('/phone/exotel/:key/greet', line, greeting(greet));
api.get('/phone/exotel/:key/say', line, greeting(said));
api.get('/phone/exotel/:key/speak', line, greeting(speakPrompt));
api.get('/phone/exotel/:key/answer', line, greeting(answerCall));
api.all('/phone/exotel/:key/key', line, form, async (req, res, next) => {
  try { const out = await pressed(hookParams(req), hookBase(req)); res.status(out.status).end(); } catch (e) { next(e); }
});
api.all('/phone/exotel/:key/voice', line, form, (req, res) => {
  const { done: _done, ...out } = voiceMessage(hookParams(req));
  res.status(200).json(out);
});
api.get('/phone/exotel/:key/audio/:file', line, async (req, res, next) => {
  try {
    const audio = await audioFile(req.params.file);
    if (!audio) return res.status(404).end();
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(audio);
  } catch (e) { next(e); }
});

// The farmer's location: search towns and villages, or the nearest village to a GPS point.
api.get('/places', async (req, res) => res.json(await searchPlaces(req.query.q)));
api.get('/places/near', (req, res) => {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!cleanPlace({ lat, lon })) return res.status(400).json({ error: 'lat and lon must be a point in India' });
  const near = nearestPlace(lat, lon);
  // Far from any village we hold: keep the exact point, named by its coordinates.
  res.json(near && near.km <= 15 ? { ...near, gps: { lat, lon } } : { name: `${lat.toFixed(3)}, ${lon.toFixed(3)}`, lat, lon, district: null, state: null, km: 0, gps: { lat, lon } });
});

// Anything the farmer says: sorted into rain report / decision / forecast / event / answer / handoff.
api.post('/ask', async (req, res) => {
  const { farmerId = 'ramesh', text = '', lang, date, context, place } = req.body ?? {};
  if (typeof text !== 'string' || text.length > 1000) return res.status(400).json({ error: 'text must be a string under 1000 characters' });
  if (date != null && !DATE.test(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  res.json(await ask({ farmerId, text, lang, date, context, place }));
});

// What farmers asked, newest first (questions MEGHNAAD could not answer are kept for the agronomists).
api.get('/asks', (req, res) => {
  const date = req.query.date;
  if (date != null && !DATE.test(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  res.json(asks({ date }));
});

api.get('/reports', (req, res) => {
  const date = req.query.date;
  if (date != null && !DATE.test(date)) return res.status(400).json({ error: 'date must be YYYY-MM-DD' });
  res.json(reportsFor(date ?? todayIST()));
});

// Reports real people sent this week (field or judges' phones), newest first: /api/reports/real?days=7&source=field
api.get('/reports/real', (req, res) => {
  const days = req.query.days == null ? 7 : Number(req.query.days);
  if (!Number.isInteger(days) || days < 1 || days > 60) return res.status(400).json({ error: 'days must be 1-60' });
  const source = req.query.source;
  if (source != null && !SOURCES.includes(source)) return res.status(400).json({ error: `source must be one of ${SOURCES.join(', ')}` });
  const reports = realReports({ days, source });
  res.json({ days, count: reports.length, villages: new Set(reports.map((r) => r.village)).size, confirmed: reports.filter((r) => r.confirmed).length, reports });
});

// Beat the Sabha: the stage opens a vote on a real past day, phones vote sow or wait, the stage reveals.
api.get('/vote', (_req, res) => res.json(currentVote()));
api.post('/vote/open', (_req, res) => {
  const v = openVote();
  if (!v) return res.status(503).json({ error: 'time machine data missing' });
  broadcast('vote', v);
  res.json(v);
});
api.post('/vote', (req, res) => {
  const v = castVote(req.body ?? {});
  if (v.error) return res.status(v.status).json({ error: v.error });
  broadcast('vote', v);
  res.json(v);
});
api.post('/vote/reveal', (_req, res) => {
  const v = revealVote();
  if (!v) return res.status(409).json({ error: 'no vote is open' });
  broadcast('vote', v);
  res.json(v);
});
api.post('/vote/close', (_req, res) => {
  const v = closeVote();
  broadcast('vote', v);
  res.json(v);
});

// Where it is raining in India today (this month's rainy districts, wettest first).
api.get('/raining-now', async (req, res) => {
  const limit = req.query.limit == null ? 8 : Number(req.query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 30) return res.status(400).json({ error: 'limit must be 1-30' });
  res.json(await rainingNow({ limit }));
});

// Side desk: schemes (sourced lines), today's mandi price (Agmarknet, with a data.gov.in key), and the photo crop doctor.
api.get('/schemes', (_req, res) => res.json({ schemes: schemeList() }));
api.get('/mandi', async (req, res) => {
  const { q = '', state, district, lang = 'en' } = req.query;
  if (typeof q !== 'string' || q.length > 200) return res.status(400).json({ error: 'q must be a short sentence or crop name' });
  res.json(await mandiAnswer({ text: q, lang: ['en', 'hi', 'gu'].includes(lang) ? lang : 'en', n: lang === 'en' ? 'Farmer' : 'Kisan bhai', state, district }));
});
// POST /api/photo { image: base64, mime, words?, crop?, lang?, place? } -> { problem, confidence, signs, steps, answer, sources }
api.post('/photo', express.json({ limit: '8mb' }), async (req, res, next) => {
  const { image, mime = 'image/jpeg', words = '', crop = null, lang = 'hi-IN', place = null } = req.body ?? {};
  if (typeof image !== 'string' || image.length < 100) return res.status(400).json({ error: 'image must be a base64 photo' });
  if (image.length > 7_000_000) return res.status(413).json({ error: 'photo too large: send it under 5 MB' });
  if (!PHOTO_TYPES.includes(mime)) return res.status(400).json({ error: `mime must be one of ${PHOTO_TYPES.join(', ')}` });
  try {
    const out = await photoDiagnosis({ image, mime, words, crop, lang: String(lang).slice(0, 2), place: place?.name ?? null });
    if (out.error) return res.status(501).json(out);
    res.json(out);
  } catch (e) { next(e); }
});

// What one false start burns on one acre of groundnut, with sources.
api.get('/seed-cost', (_req, res) => res.json(seedCost()));

api.post('/sabha', async (req, res, next) => {
  try {
    const sabha = await runSabha(req.body ?? {});
    // Template wording by default (fast). { llm: true } waits ~8 s for LLM wording; or show this result
    // at once and send it to POST /api/phrase to swap in friendlier lines when they arrive.
    res.json(req.body?.llm === true ? await phrase(sabha) : { ...sabha, phrasing: 'template' });
  } catch (e) {
    next(e);
  }
});

// The real-speech test (web #/speechtest): sentences read aloud on a phone; runs are kept and listed.
api.post('/speechtest', (req, res) => {
  const out = saveRun(req.body ?? {});
  if (out.error) return res.status(400).json(out);
  res.json(out);
});
api.get('/speechtest', (_req, res) => res.json({ runs: listRuns() }));

api.get('/scoreboard', (_req, res) => res.json(scoreboard()));
api.get('/facts', (_req, res) => res.json(facts()));
api.get('/accuracy', (_req, res) => res.json(accuracy()));

// Daily satellite series for one district and year, for Time Machine charts:
// /api/series?district=Amreli&year=2015  -> { dates, rainMm (IMERG), soilMoisture (ESA CCI) }
api.get('/series', (req, res) => {
  const district = String(req.query.district ?? 'Amreli');
  const year = Number(req.query.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2026) return res.status(400).json({ error: 'year must be 2000-2026' });
  const dates = [];
  for (let t = Date.UTC(year, 4, 15); t <= Date.UTC(year, 9, 31); t += 864e5) dates.push(new Date(t).toISOString().slice(0, 10));
  res.json({ district, year, dates,
    rainMm: dates.map((d) => imergAt(district, d)),
    soilMoisture: dates.map((d) => soilMoistureAt(district, d)?.sm ?? null),
    sources: { rainMm: 'NASA GPM IMERG Final V07 (district mean)', soilMoisture: 'ESA CCI Soil Moisture v09.2 (district mean, m3/m3)' } });
});

// NASA MODIS greenness around Amreli, every 16 days 2000-2025 (did crops green up after sowing?)
api.get('/ndvi', (_req, res) => {
  const n = cache('ndvi-amreli.json');
  if (!n) return res.status(503).json({ error: 'ndvi data missing' });
  res.json({ source: n.source, box: n.box, series: n.series });
});

// Monthly GRACE water-storage series for one district: /api/water-storage?district=Amreli
api.get('/water-storage', (req, res) => {
  const g = cache('grace-districts.json');
  const d = g?.districts?.[String(req.query.district ?? '')];
  if (!d) return res.status(404).json({ error: 'unknown district' });
  res.json({ district: req.query.district, source: g.source, units: g.units, note: g.note, months: g.months,
    seriesCm: d.series.map((mm) => mm / 10), trendCmPerYear: d.trendCmPerYear });
});

// Lightning climate at any point: /api/lightning?lat=21.74&lon=71.23
api.get('/lightning', (req, res) => {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: 'lat and lon are required numbers' });
  res.json(lightningAt(lat, lon) ?? { error: 'no lightning data for that point' });
});

// Village search across all states we have (e.g. /api/villages?q=chital or ?q=nashik&state=mh).
api.get('/villages', (req, res) => {
  const { q, state, district } = req.query;
  if (!q) return res.json({ boundaries: statesAvailable(), osm: osmStates() });
  // A state/district filter searches the DataMeet boundaries; otherwise search everywhere, any script.
  res.json(state || district ? searchVillages(String(q), { state, district, limit: 15 }) : searchAll(String(q), { limit: 15 }));
});

// Every district's rain climate + false-start record, for the India globe.
let districtsMemo;
// Sowing fit by month for all 121 crops in one district: /api/crops?district=Amreli (or ?lat=&lon=).
api.get('/crops', (req, res) => {
  const { district, lat, lon } = req.query;
  const out = cropCalendar({ district: district ? String(district) : undefined, lat: lat != null ? Number(lat) : undefined, lon: lon != null ? Number(lon) : undefined });
  if (!out) return res.status(404).json({ error: 'unknown district; pass ?district= or ?lat=&lon=' });
  res.json(out);
});

api.get('/districts', (_req, res) => {
  if (!districtsMemo) {
    const normals = cache('imd-district-normals.json')?.districts ?? {};
    const fs = Object.fromEntries((cache('imd-districts.json')?.districts ?? []).map((d) => [d.district, d]));
    const temp = cache('imd-district-temperature.json')?.districts ?? {};
    const ext = cache('imd-district-extremes.json')?.districts ?? {};
    const ltg = cache('lightning-districts.json')?.districts ?? {};
    const grace = cache('grace-districts.json')?.districts ?? {};
    const ivi = cache('imerg-vs-imd.json')?.districts ?? {};
    districtsMemo = { source: 'IMD 0.25 deg gridded rainfall; IMD 1 deg gridded temperature; NASA TRMM LIS lightning', normalPeriod: '1991-2020',
      districts: Object.entries(normals).map(([name, n]) => ({ district: name, ...n,
        falseStartPct30y: fs[name]?.falseStartPct30y ?? null, severePct30y: fs[name]?.severePct30y ?? null,
        medianOnsetDaysAfter20May: fs[name]?.medianOnsetDaysAfter20May ?? null, temperature: temp[name] ?? null, rainDays: ext[name] ?? null, lightning: ltg[name] ?? null,
        waterStorage: grace[name] ? { trendCmPerYear: grace[name].trendCmPerYear, last12MonthsCm: grace[name].last12MonthsCm, lowestCm: grace[name].lowestCm, lowestMonth: grace[name].lowestMonth } : null,
        satelliteVsGauges: ivi[name] ? { medianDiffPct: ivi[name].medianDiffPct, medianAbsDiffPct: ivi[name].medianAbsDiffPct, years: ivi[name].years } : null })) };
  }
  res.json(districtsMemo);
});

// Live stream of new reports (Server-Sent Events), so phones in the room land raindrops on the big screen.
api.get('/events', (req, res) => subscribe(req, res));

api.get('/timemachine', (_req, res) => {
  const tm = timeMachine();
  if (!tm) return res.status(503).json({ error: 'time machine data missing' });
  res.json(tm);
});

// LLM rewording of a Sabha result already shown on screen (numbers and decision never change).
api.post('/phrase', async (req, res) => {
  const s = req.body ?? {};
  if (!Array.isArray(s.agents) || !s.speech?.text || !s.referee) return res.status(400).json({ error: 'send the /api/sabha response body' });
  if (!llmEnabled()) return res.status(501).json({ error: 'key not set' });
  res.json(await phrase(s));
});

// Sarvam speech proxies. Without a key they answer 501 so the browser falls back to its own voice.
// POST /api/stt?lang=hi-IN&mode=codemix  body = raw audio (audio/webm, audio/wav, ...), max 15 s / 10 MB
api.post('/stt', express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }), async (req, res, next) => {
  if (!sarvamEnabled()) return res.status(501).json({ error: 'key not set' });
  if (!req.body?.length) return res.status(400).json({ error: 'send the recording as the request body (audio/*)' });
  try {
    res.json(await speechToText(req.body, { lang: req.query.lang || 'unknown', mode: req.query.mode || 'codemix', mime: req.get('content-type') }));
  } catch (e) { next(e); }
});

// POST /api/tts { text, lang, speaker?, pace? }  -> audio/mpeg (cached lines are free)
// MEGHNAAD's fixed lines in any Sarvam language: { text, target, source? = en-IN } -> { text }. Cached; digits kept.
api.post('/translate', async (req, res, next) => {
  if (!sarvamEnabled()) return res.status(501).json({ error: 'key not set' });
  const { text, source = 'en-IN', target } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) return res.status(400).json({ error: 'text must be 1-1000 characters' });
  if (!knownLang(source) || !knownLang(target)) return res.status(400).json({ error: `languages must be among ${ALL_LANGS.join(', ')}` });
  try {
    res.json({ text: source === 'en-IN' ? await fromEnglish(text.trim(), target) : await translate(text.trim(), { source, target }), target });
  } catch (e) { next(e); }
});

api.post('/tts', async (req, res, next) => {
  if (!sarvamEnabled()) return res.status(501).json({ error: 'key not set' });
  const { text, lang = 'hi-IN', speaker, pace } = req.body ?? {};
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) return res.status(400).json({ error: 'text must be 1-1000 characters' });
  if (!VOICE_LANGS.includes(lang)) return res.status(400).json({ error: `Sarvam speaks ${VOICE_LANGS.join(', ')}` });
  try {
    const { audio, cached } = await textToSpeech(text.trim(), { lang, speaker, pace });
    res.set({ 'Content-Type': 'audio/mpeg', 'X-Cached': String(cached) }).send(audio);
  } catch (e) { next(e); }
});

api.use((_req, res) => res.status(404).json({ error: 'unknown endpoint' }));
