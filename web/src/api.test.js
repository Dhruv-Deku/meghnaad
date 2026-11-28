import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getConfig, postReport, postSabha, getReports, getTimeMachine, isUsingMock, subscribeMock, ApiError } from './api.js';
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
  it('postReport falls back to mock/report.json when the server hangs for 3 s', async () => {
    vi.stubGlobal('fetch', hangingFetch());
    const p = postReport({ farmerId: 'ramesh', text: 'aadha ghanta tez hui', missedCalls: 2, lang: 'hi-IN' });
    await vi.advanceTimersByTimeAsync(3000);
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
    await vi.advanceTimersByTimeAsync(3000);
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
    expect(tm.falseStart).toEqual({ sowDate: '2015-06-25', dryDays: 27 });
  });
});

describe('getConfig', () => {
  it('yields {sarvam:false, llm:false} on HTTP 501', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ error: 'key not set' }, 501)));
    await expect(getConfig()).resolves.toEqual({ sarvam: false, llm: false });
  });

  it('yields {sarvam:false, llm:false} on a network error, even with ?mock=off', async () => {
    vi.stubGlobal('location', { search: '?mock=off' });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('down'))));
    await expect(getConfig()).resolves.toEqual({ sarvam: false, llm: false });
  });

  it('passes through the server answer', async () => {
    vi.stubGlobal('fetch', vi.fn(() => jsonResponse({ sarvam: true, llm: false })));
    await expect(getConfig()).resolves.toEqual({ sarvam: true, llm: false });
  });
});
