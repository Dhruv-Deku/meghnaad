// The only module that talks to the backend. Shapes follow docs/TEAM-GUIDE.md §9 (our handshake with server/).
// If the server doesn't answer within 3 s, each call falls back to the bundled mock JSON so the UI never breaks.
// The fallback is never silent: subscribeMock() drives the "MOCK" badge, and ?mock=off disables it entirely
// (integration errors then surface as ApiError). Run Demo passes { alwaysFallback: true } so it can never fail.
import configMock from './mock/config.json';
import reportMock from './mock/report.json';
import reportMissedMock from './mock/report-missed.json';
import sabhaMock from './mock/sabha.json';
import sabhaJeeraMock from './mock/sabha-jeera.json';
import reportsMock from './mock/reports.json';
import timeMachineMock from './mock/timemachine.json';

export const TIMEOUT_MS = 3000;
const KEYLESS_CONFIG = { sarvam: false, llm: false };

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

async function fetchJson(path, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ApiError(`${path} did not answer within ${TIMEOUT_MS / 1000} s`, { path, kind: 'timeout' }));
    }, TIMEOUT_MS);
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

async function call(path, init, mock, { alwaysFallback = false } = {}) {
  try {
    const data = await fetchJson(path, init);
    setUsingMock(false);
    return data;
  } catch (err) {
    if (isMockOff() && !alwaysFallback) throw err;
    setUsingMock(true);
    return clone(mock);
  }
}

/** GET /api/config → { sarvam, llm }. Any failure means keyless, which is always safe. */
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

/** POST /api/report. Send text and/or missedCalls. → { report, readBack, clarify } */
export function postReport({ farmerId, text, missedCalls, lang }, opts) {
  const body = { farmerId };
  if (text != null && text !== '') body.text = text;
  if (missedCalls != null) body.missedCalls = missedCalls;
  body.lang = lang;
  const mock = body.text ? reportMock : reportMissedMock;
  return call('/api/report', { method: 'POST', body }, mock, opts);
}

/** POST /api/sabha. question ∈ sow | irrigate | spray | frost | harvest → { agents, referee, speech } */
export function postSabha({ farmerId, crop, question }, opts) {
  const mock = crop === 'jeera' ? sabhaJeeraMock : sabhaMock;
  return call('/api/sabha', { method: 'POST', body: { farmerId, crop, question } }, mock, opts);
}

/** GET /api/reports → other farmers' reports for the map. */
export function getReports(opts) {
  return call('/api/reports', undefined, reportsMock, opts);
}

/** GET /api/timemachine → the June 2015 Amreli false-start replay. */
export function getTimeMachine(opts) {
  return call('/api/timemachine', undefined, timeMachineMock, opts);
}
