// The only module that talks to the backend. Shapes follow docs/CONTRACT.md (v3.1), which wins over the guide.
// If the server doesn't answer within 4 s, each call falls back to bundled mock JSON (recorded from the real
// server) so the UI never goes blank. The fallback is never silent: subscribeMock() drives the "MOCK" badge,
// and ?mock=off disables it (integration errors then surface as ApiError). Run Demo passes
// { alwaysFallback: true } so it can never fail. A mock only stands in when it answers the same question:
// the 2015 Amreli series never pretends to be 2025.
import configMock from './mock/config.json';
import reportMock from './mock/report.json';
import reportMissedMock from './mock/report-missed.json';
import sabhaMock from './mock/sabha.json';
import sabhaJeeraMock from './mock/sabha-jeera.json';
import reportsMock from './mock/reports.json';
import timeMachineMock from './mock/timemachine.json';
import factsMock from './mock/facts.json';
import scoreboardMock from './mock/scoreboard.json';
import districtsMock from './mock/districts.json';
import villagesMock from './mock/villages.json';
import lightningMock from './mock/lightning.json';
import waterStorageMock from './mock/water-storage.json';
import seriesMock from './mock/series.json';
import ndviMock from './mock/ndvi.json';
import accuracyMock from './mock/accuracy.json';

export const TIMEOUT_MS = 4000;
/** Big, one-off data loads (the 2 MB district table) get longer than the call flow's 4 s. */
export const DATA_TIMEOUT_MS = 20000;
const KEYLESS_CONFIG = { sarvam: false, llm: false, scenarios: [] };
/** The day the bundled replay mocks were recorded for (golden path A). */
export const MOCK_DATE = '2015-06-25';

export class ApiError extends Error {
  constructor(message, { status = null, path = '', kind = 'http' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.path = path;
    this.kind = kind; // timeout | network | http | json
  }
}

let usingMock = false;
const listeners = new Set();

function setUsingMock(value) {
  if (usingMock === value) return;
  usingMock = value;
  listeners.forEach((fn) => fn(value));
}

export const isUsingMock = () => usingMock;

/** Subscribe to mock-fallback changes. Returns an unsubscribe function. */
export function subscribeMock(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function isMockOff() {
  const search = globalThis.location?.search ?? '';
  return new URLSearchParams(search).get('mock') === 'off';
}

const clone = (obj) => JSON.parse(JSON.stringify(obj));

/** '/api/x' plus ?key=value for every value that is set. */
export function withQuery(path, params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') q.set(k, String(v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

async function fetchJson(path, { method = 'GET', body, timeoutMs = TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError(`${path} did not answer within ${timeoutMs / 1000} s`, { path, kind: 'timeout' }));
    }, timeoutMs);
  });
  const request = (async () => {
    let res;
    try {
      res = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch (err) {
      throw new ApiError(`${path}: ${err.message || 'network error'}`, { path, kind: 'network' });
    }
    if (!res.ok) throw new ApiError(`${path} answered HTTP ${res.status}`, { status: res.status, path, kind: 'http' });
    try {
      return await res.json();
    } catch {
      throw new ApiError(`${path} returned invalid JSON`, { status: res.status, path, kind: 'json' });
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** mock: the fallback value, or null when no bundled answer fits this request (the error is then thrown). */
async function call(path, init, mock, { alwaysFallback = false, allowMock = true } = {}) {
  try {
    const data = await fetchJson(path, init);
    setUsingMock(false);
    return data;
  } catch (err) {
    if ((isMockOff() && !alwaysFallback) || mock == null || !allowMock) throw err;
    setUsingMock(true);
    return clone(mock);
  }
}

const isMockDate = (date) => date == null || date === MOCK_DATE;

/** GET /api/config → { sarvam, llm, today, scenarios[] }. Any failure means keyless, which is always safe. */
export async function getConfig() {
  try {
    const data = await fetchJson('/api/config');
    setUsingMock(false);
    return { ...KEYLESS_CONFIG, ...data };
  } catch {
    if (!isMockOff()) setUsingMock(true);
    return clone(configMock);
  }
}

/** POST /api/report. Send text and/or missedCalls; date replays a past day. → { report, readBack, clarify } */
export function postReport({ farmerId, text, missedCalls, lang, date, place }, opts) {
  const body = { farmerId };
  if (place) body.place = place;
  if (text != null && text !== '') body.text = text;
  if (missedCalls != null) body.missedCalls = missedCalls;
  body.lang = lang;
  if (date) body.date = date;
  // A messy sentence may go to the LLM for up to 8 s. The bundled report only stands in on the replay day it
  // was recorded for; on any other day a slow answer is waited for, not replaced by someone else's words.
  const mock = !isMockDate(date) ? null : body.text ? reportMock : reportMissedMock;
  return call('/api/report', { method: 'POST', body, timeoutMs: 15000 }, mock, opts);
}

/** A cold Megh Sabha fetches live forecasts and NASA data (5-10 s), so it gets more than the call flow's 4 s. */
export const SABHA_TIMEOUT_MS = 25000;

/** POST /api/sabha, after /api/report. question ∈ sow | irrigate | spray | frost | harvest. → { agents, referee, speech, ... }
 *  The bundled answers stand in only for the question they were recorded for (2015 groundnut sow, live jeera sow);
 *  any other question shows the error with Retry rather than another crop's advice. */
export function postSabha({ farmerId, crop, question, date, lang, place }, opts) {
  const body = { farmerId, crop, question };
  if (place) body.place = place;
  if (date) body.date = date;
  if (lang) body.lang = lang;   // the advice is spoken in the chat's language
  const mock = question !== 'sow' ? null
    : crop === 'jeera' ? sabhaJeeraMock
      : crop === 'groundnut' && isMockDate(date) ? sabhaMock : null;
  return call('/api/sabha', { method: 'POST', body, timeoutMs: SABHA_TIMEOUT_MS }, mock, opts);
}

/** POST /api/ask: anything the farmer said → { intent: rain_report | decision | forecast | event | answer | handoff | done,
 *  crop?, question?, speech?: { text, lang } }. The fallback is a rain report, so the call never dead-ends offline. */
export function postAsk({ farmerId, text, lang, date, context, place }, opts) {
  const body = { farmerId, text, lang };
  if (place) body.place = place;      // the farmer's chosen location
  if (date) body.date = date;
  if (context) body.context = context;   // the last answer's, so "aur kal?" follows on
  return call('/api/ask', { method: 'POST', body, timeoutMs: 20000 }, { intent: 'rain_report', speech: null }, opts);
}

/** POST /api/translate: one of MEGHNAAD's English lines in another Sarvam language, cached here for the session. */
const translated = new Map();
export async function postTranslate(text, target) {
  const key = `${target}\n${text}`;
  if (!translated.has(key)) {
    translated.set(key, call('/api/translate', { method: 'POST', body: { text, target }, timeoutMs: 15000 }, null, { allowMock: false })
      .then((r) => r.text).catch((err) => { translated.delete(key); throw err; }));
  }
  return translated.get(key);
}

/** POST /api/phrase with a Sabha result → the same result with warmer agent lines (`phrasing: "llm"`) when an LLM
 *  key is set. Numbers and the spoken advice never change. Takes 6-10 s, so it has its own timeout and no mock. */
export function postPhrase(sabha) {
  return call('/api/phrase', { method: 'POST', body: sabha, timeoutMs: 25000 }, null, { allowMock: false });
}

/** GET /api/reports?date= → reports for that day (replays include simulated neighbours and one fake). */
export function getReports({ date } = {}, opts) {
  return call(withQuery('/api/reports', { date }), undefined, isMockDate(date) ? reportsMock : [], opts);
}

/** GET /api/timemachine → the June 2015 Amreli false-start replay. */
export function getTimeMachine(opts) {
  return call('/api/timemachine', undefined, timeMachineMock, opts);
}

/** GET /api/facts → { local[], national[] }, each { id, text, value, unit, source, url?, note? }. */
export function getFacts(opts) {
  return call('/api/facts', undefined, factsMock, opts);
}

/** GET /api/scoreboard → folk sayings scored against measured Amreli rain. */
export function getScoreboard(opts) {
  return call('/api/scoreboard', undefined, scoreboardMock, opts);
}

/** GET /api/districts → { source, normalPeriod, districts[] } (offline: Amreli only). */
export function getDistricts(opts) {
  return call('/api/districts', { timeoutMs: DATA_TIMEOUT_MS }, districtsMock, opts);
}

let districtsCache = null;
/** The district table, fetched once per visit and shared by the map and the proof screens. */
export function getDistrictsCached() {
  districtsCache ??= getDistricts().catch((err) => { districtsCache = null; throw err; });
  return districtsCache;
}

/** GET /api/crops?district= → every crop's sowing fit by month in that district, for the Data desk. */
export function getCrops(district) {
  return call(withQuery('/api/crops', { district }), { timeoutMs: DATA_TIMEOUT_MS }, null, { allowMock: false });
}

/** GET /api/places?q= → towns (geocoder) and villages for the location picker. */
export function getPlaces(q) {
  return call(withQuery('/api/places', { q }), { timeoutMs: 8000 }, null, { allowMock: false });
}

/** GET /api/places/near?lat&lon → the nearest village or town to a GPS point. */
export function getNearPlace(lat, lon) {
  return call(withQuery('/api/places/near', { lat, lon }), { timeoutMs: 15000 }, null, { allowMock: false });
}

/** GET /api/villages?q= → village matches in any Indian script. */
export function getVillages(q, opts) {
  return call(withQuery('/api/villages', { q }), undefined, /chital/i.test(q ?? '') ? villagesMock : null, opts);
}

/** GET /api/lightning?lat=&lon= → { flashesPerKm2Year, indiaMedian, vsIndia, source }. */
export function getLightning({ lat, lon }, opts) {
  const nearChital = Math.abs(lat - 21.74) < 0.05 && Math.abs(lon - 71.23) < 0.05;
  return call(withQuery('/api/lightning', { lat, lon }), undefined, nearChital ? lightningMock : null, opts);
}

/** GET /api/water-storage?district= → monthly GRACE series (cm). */
export function getWaterStorage(district, opts) {
  return call(withQuery('/api/water-storage', { district }), { timeoutMs: DATA_TIMEOUT_MS }, district === 'Amreli' ? waterStorageMock : null, opts);
}

/** GET /api/series?district=&year= → daily IMERG rain and ESA soil moisture, 15 May - 31 Oct. */
export function getSeries({ district, year }, opts) {
  const fits = district === 'Amreli' && Number(year) === 2015;
  return call(withQuery('/api/series', { district, year }), { timeoutMs: DATA_TIMEOUT_MS }, fits ? seriesMock : null, opts);
}

/** GET /api/ndvi → MODIS greenness around Amreli, every 16 days 2000-2025. */
export function getNdvi(opts) {
  return call('/api/ndvi', { timeoutMs: DATA_TIMEOUT_MS }, ndviMock, opts);
}

/** GET /api/accuracy → measured accuracy: speech, satellite, forecasts, sowing advice (CONTRACT v3.3). */
export function getAccuracy(opts) {
  return call('/api/accuracy', { timeoutMs: DATA_TIMEOUT_MS }, accuracyMock, opts);
}

/**
 * Live reports from GET /api/events (Server-Sent Events). Calls onReport for every "report" event.
 * Returns a function that closes the stream. Does nothing where EventSource is missing.
 */
export function subscribeEvents(onReport) {
  if (typeof EventSource === 'undefined') return () => {};
  const es = new EventSource('/api/events');
  es.addEventListener('report', (e) => {
    try { onReport(JSON.parse(e.data)); } catch { /* ignore a malformed event */ }
  });
  return () => es.close();
}
