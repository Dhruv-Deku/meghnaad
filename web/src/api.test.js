import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getConfig, postReport, postSabha, getReports, getTimeMachine, getSeries, getVillages, getDistricts, withQuery, isUsingMock, subscribeMock, ApiError } from './api.js';
import reportMock from './mock/report.json';
import missedMock from './mock/report-missed.json';
import sabhaMock from './mock/sabha.json';

const hangingFetch = () => vi.fn(() => new Promise(() => {}));
const jsonResponse = (body, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('location', { search: '' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('mock fallback', () => {
  it('postReport falls back to mock/report.json when the server hangs for 15 s (the LLM may take 8)', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = postReport({ farmerId: 'ramesh', text: 'aadha ghanta tez hui', missedCalls: 2, lang: 'hi-IN' });
    await vi.advanceTimersByTimeAsync(15000);
    await expect(p).resolves.toEqual(reportMock);
    expect(isUsingMock()).toBe(true);
  });

  it('postReport with missed calls only falls back to the provisional mock', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const res = await postReport({ farmerId: 'ramesh', missedCalls: 2, lang: 'hi-IN' });
    expect(res).toEqual(missedMock);
    expect(res.report.provisional).toBe(true);
  });

  it('with ?mock=off a hanging server rejects with ApiError instead of using mocks', async () => {
    vi.stubGlobal('location', { search: '?mock=off' });
    vi.stubGlobal('fetch', hangingFetch());
    const p = postReport({ farmerId: 'ramesh', text: 'x', lang: 'hi-IN' });
    const assertion = expect(p).rejects.toBeInstanceOf(ApiError);
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
  });

  it('alwaysFallback (Run Demo) uses mocks even with ?mock=off', async () => {
    vi.stubGlobal('location', { search: '?mock=off' });
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ error: 'boom' }, 500)));
    await expect(postSabha({ farmerId: 'ramesh', crop: 'groundnut', question: 'sow' }, { alwaysFallback: true }))
      .resolves.toEqual(sabhaMock);
  });

  it('a real answer clears the mock flag and notifies subscribers', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse([])));
    await getReports(); // known starting state: real answer, flag false
    const seen = [];
    const unsub = subscribeMock((v) => seen.push(v));
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('down'))));
    await getReports();
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse([])));
    await expect(getReports()).resolves.toEqual([]);
    expect(isUsingMock()).toBe(false);
    expect(seen).toEqual([true, false]);
    unsub();
  });

  it('sends the contract request body to POST /api/report', async () => {
    const fetchMock = vi.fn(() => jsonResponse(reportMock));
    vi.stubGlobal('fetch', fetchMock);
    await postReport({ farmerId: 'ramesh', text: 'a b c', missedCalls: 2, lang: 'hi-IN' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/report');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({ farmerId: 'ramesh', text: 'a b c', missedCalls: 2, lang: 'hi-IN' });
  });

  it('getTimeMachine falls back on HTTP 500', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ error: 'x' }, 500)));
    const tm = await getTimeMachine();
    expect(tm.falseStart).toMatchObject({ sowDate: '2015-06-26', dryDays: 27 });
  });
});

describe('getConfig', () => {
  it('yields {sarvam:false, llm:false} on HTTP 501', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ error: 'key not set' }, 501)));
    await expect(getConfig()).resolves.toMatchObject({ sarvam: false, llm: false });
  });

  it('yields {sarvam:false, llm:false} on a network error, even with ?mock=off', async () => {
    vi.stubGlobal('location', { search: '?mock=off' });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('down'))));
    await expect(getConfig()).resolves.toMatchObject({ sarvam: false, llm: false });
  });

  it('passes through the server answer', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ sarvam: true, llm: false })));
    await expect(getConfig()).resolves.toMatchObject({ sarvam: true, llm: false, scenarios: [] });
  });
});

describe('contract v3 additions', () => {
  it('sends the scenario date on POST /api/report and /api/sabha', async () => {
    const fetchMock = vi.fn(() => jsonResponse({}));
    vi.stubGlobal('fetch', fetchMock);
    await postReport({ farmerId: 'ramesh', missedCalls: 3, lang: 'hi-IN', date: '2015-06-25' });
    await postSabha({ farmerId: 'ramesh', crop: 'groundnut', question: 'sow', date: '2015-06-25' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).date).toBe('2015-06-25');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ farmerId: 'ramesh', crop: 'groundnut', question: 'sow', date: '2015-06-25' });
  });

  it('asks /api/reports for the scenario day', async () => {
    const fetchMock = vi.fn(() => jsonResponse([]));
    vi.stubGlobal('fetch', fetchMock);
    await getReports({ date: '2015-06-25' });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/reports?date=2015-06-25');
  });

  it('never answers a different question with a mock', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('down'))));
    await expect(getSeries({ district: 'Amreli', year: 2015 })).resolves.toHaveProperty('rainMm');
    await expect(getSeries({ district: 'Amreli', year: 2025 })).rejects.toBeInstanceOf(ApiError);
    await expect(getVillages('Gundlupet')).rejects.toBeInstanceOf(ApiError);
    await expect(getReports({ date: '2025-05-22' })).resolves.toEqual([]);
  });

  it('builds query strings and skips empty values', () => {
    expect(withQuery('/api/series', { district: 'Amreli', year: 2015 })).toBe('/api/series?district=Amreli&year=2015');
    expect(withQuery('/api/reports', { date: undefined })).toBe('/api/reports');
  });
});

describe('data loads', () => {
  it('give the big district table 20 s instead of 4', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = getDistricts();
    let settled = false;
    p.then(() => { settled = true; }, () => { settled = true; });
    await vi.advanceTimersByTimeAsync(5000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(15000);
    await expect(p).resolves.toHaveProperty('districts');
  });
});

describe('bundled answers never stand in for a different question', () => {
  it('a wheat irrigation question that fails shows the error, not the 2015 groundnut sample', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(postSabha({ farmerId: 'ramesh', crop: 'wheat', question: 'irrigate', date: '2026-11-29' })).rejects.toBeInstanceOf(ApiError);
  });
  it('a live-day report that fails is not replaced by the 2015 sample', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(postReport({ farmerId: 'ramesh', text: 'x', lang: 'hi-IN', date: '2026-11-29' })).rejects.toBeInstanceOf(ApiError);
  });
});
