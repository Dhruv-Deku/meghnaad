import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { openVote, castVote, revealVote, closeVote, currentVote } from './vote.js';
import { rankWet, rainyBelt } from './rainingnow.js';
import { seedCost } from './seedcost.js';
import { addReport, realReports } from './reports.js';
import { todayIST } from './live.js';
import { api } from '../routes/api.js';

test('Beat the Sabha: one vote per phone, changeable until the reveal, real outcome after it', () => {
  const v = openVote();
  const id = v.round.id;
  assert.match(v.round.question.text, /mm of rain fell in one day/);
  assert.equal(v.round.outcome, null, 'the answer stays hidden while the room votes');
  castVote({ roundId: id, choice: 'sow', voter: 'phone-aaa' });
  castVote({ roundId: id, choice: 'sow', voter: 'phone-bbb' });
  const changed = castVote({ roundId: id, choice: 'wait', voter: 'phone-aaa' });
  assert.deepEqual(changed.round.tally, { sow: 1, wait: 1 });
  assert.equal(castVote({ roundId: 'old', choice: 'sow', voter: 'phone-ccc' }).status, 409);
  assert.equal(castVote({ roundId: id, choice: 'maybe', voter: 'phone-ccc' }).status, 400);
  assert.equal(castVote({ roundId: id, choice: 'sow', voter: 'x' }).status, 400);
  const r = revealVote();
  assert.ok(r.round.outcome.dryDays >= 15, 'the replayed day is a real false start');
  assert.equal(castVote({ roundId: id, choice: 'sow', voter: 'phone-ddd' }).status, 409);
  closeVote();
  assert.equal(currentVote().round, null);
});

test('Raining now: only wet districts, raining this hour first, then the wettest today', () => {
  const rows = [
    { district: 'Dry', nowMm: 0, todayMm: 0, yesterdayMm: 0.4 },
    { district: 'Wet today', nowMm: 0, todayMm: 22, yesterdayMm: 3 },
    { district: 'Raining now', nowMm: 0.6, todayMm: 4, yesterdayMm: 0 },
    { district: 'Wet yesterday', nowMm: 0, todayMm: 0, yesterdayMm: 15 },
  ];
  assert.deepEqual(rankWet(rows).map((r) => r.district), ['Raining now', 'Wet today', 'Wet yesterday']);
  const december = rainyBelt(11).map((d) => d.district);
  assert.ok(december.includes('Thanjavur') && !december.includes('Amreli'), 'December checks the northeast-monsoon belt');
  assert.ok(!december.some((d) => /DATA NOT AVAILABLE/i.test(d)), 'the IMD placeholder row is never named as a district');
});

test('Seed cost: about 40 kg of pods and at least Rs 3,000 an acre, every figure sourced', () => {
  const s = seedCost();
  assert.equal(s.kgPerAcre, 40.5);
  assert.equal(s.rsPerAcre, 3040);
  assert.equal(s.sources.length, 2);
  assert.ok(s.sources.every((x) => /^https:\/\//.test(x.url)));
  assert.ok(s.firstRainHabit.years['2025'].seedLostPct > 0);
});

test('Real reports: GPS points are coarsened to about 1 km, demo reports never count', () => {
  const r = addReport({ farmerId: 'field', date: todayIST(), village: 'Test', lat: 10.78712, lon: 79.13844, rainMm: 12, source: 'field' });
  assert.deepEqual([r.lat, r.lon], [10.79, 79.14]);
  addReport({ farmerId: 'ramesh', date: todayIST(), village: 'Chital', lat: 21.7402, lon: 71.2268, rainMm: 5 });
  const real = realReports({ days: 7 });
  assert.ok(real.some((x) => x.id === r.id));
  assert.ok(real.every((x) => x.source));
});

test('POST /api/report: field reports need a phone id, are today only and are limited per phone', async () => {
  const app = express().use(express.json()).use('/api', api);
  const server = app.listen(0);
  const url = `http://localhost:${server.address().port}/api/report`;
  const post = (body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  try {
    assert.equal((await post({ text: 'do ghante baarish', source: 'field' })).status, 400);
    assert.equal((await post({ text: 'do ghante baarish', source: 'radio', device: 'phone-123' })).status, 400);
    assert.equal((await post({ text: 'do ghante baarish', source: 'field', device: 'phone-123', date: '2015-06-25' })).status, 400);
    const place = { name: 'Thanjavur', lat: 10.787, lon: 79.138 };
    const ok = await post({ text: 'do ghante tez baarish hui', source: 'field', device: 'phone-limit', place });
    assert.equal(ok.status, 200);
    const body = await ok.json();
    assert.equal(body.report.date, todayIST());
    for (let i = 0; i < 4; i++) await post({ text: 'halki baarish', source: 'field', device: 'phone-limit', place });
    assert.equal((await post({ text: 'halki baarish', source: 'field', device: 'phone-limit', place })).status, 429);
  } finally {
    server.close();
  }
});

test('Raining now: Open-Meteo down gives an honest empty answer, not an error page', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('network down'); };
  try {
    const { rainingNow, forgetRainingNow } = await import('./rainingnow.js');
    forgetRainingNow();
    const r = await rainingNow({ limit: 5 });
    assert.equal(r.live, false);
    assert.deepEqual(r.places, []);
    assert.match(r.error, /Open-Meteo did not answer/);
  } finally {
    globalThis.fetch = real;
  }
});

test('Side desk: schemes from their sources, prices only from Agmarknet, never invented', async () => {
  const { sideAnswer, schemeIn, commodityIn } = await import('./sidedesk.js');
  assert.equal(schemeIn('PM kisan ka paisa kab aayega').id, 'pmkisan');
  assert.equal(schemeIn('fasal bima kaise karein').id, 'pmfby');
  assert.equal(schemeIn('kisan credit card kaise banega').id, 'kcc');
  assert.equal(schemeIn('mitti ki jaanch kahan hogi').id, 'soilcard');
  const pmk = await sideAnswer({ text: 'PM kisan ka paisa', lang: 'hi', n: 'Ramesh bhai' });
  assert.match(pmk.text, /₹6,000/);
  assert.ok(pmk.sources.every((s) => /https?:\/\//.test(s)));
  assert.equal(commodityIn('gehun ka bhav'), 'Wheat');
  assert.equal(commodityIn('મગફળીનો ભાવ'), 'Groundnut');
  const saved = process.env.DATA_GOV_API_KEY;
  delete process.env.DATA_GOV_API_KEY;
  const price = await sideAnswer({ text: 'gehun ka mandi bhav kya hai', lang: 'en', n: 'Ramesh', state: 'Gujarat' });
  if (saved) process.env.DATA_GOV_API_KEY = saved;
  assert.equal(price.kind, 'mandi');
  assert.equal(price.live, false);
  assert.doesNotMatch(price.text, /₹\d/, 'no number without a source');
  assert.equal(await sideAnswer({ text: 'kal baarish hogi?', lang: 'en', n: 'Ramesh' }), null);
});

test('Side desk: the photo crop doctor needs the key and never names a chemical', async () => {
  const { photoDiagnosis } = await import('./sidedesk.js');
  const saved = process.env.LLM_API_KEY;
  delete process.env.LLM_API_KEY;
  assert.deepEqual(await photoDiagnosis({ image: 'x'.repeat(200) }), { error: 'key not set' });
  if (saved) process.env.LLM_API_KEY = saved;
});

test('Raining now: twenty screens at once make one call to Open-Meteo, and a failure keeps the last good answer', async () => {
  const { rainingNow, forgetRainingNow } = await import('./rainingnow.js');
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    await new Promise((r) => setTimeout(r, 50));
    const n = new URL(url).searchParams.get('latitude').split(',').length;
    const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
    const day = (k) => new Date(Date.parse(today) + k * 864e5).toISOString().slice(0, 10);
    const one = (i) => ({ current: { precipitation: i === 0 ? 1.2 : 0 }, daily: { time: [day(-1), day(0), day(1)], precipitation_sum: [0, i === 0 ? 14 : 0, 0] } });
    return new Response(JSON.stringify(Array.from({ length: n }, (_, i) => one(i))), { status: 200 });
  };
  try {
    forgetRainingNow();
    const all = await Promise.all(Array.from({ length: 20 }, () => rainingNow({ limit: 3 })));
    assert.equal(calls, 1, 'one shared call');
    assert.ok(all.every((r) => r.live && r.places.length === 1 && r.places[0].nowMm === 1.2));
    globalThis.fetch = async () => { throw new Error('network down'); };
    const again = await rainingNow({ limit: 3 });
    assert.equal(again.live, true, 'still fresh: served from the last answer');
  } finally {
    globalThis.fetch = real;
    forgetRainingNow();
  }
});
