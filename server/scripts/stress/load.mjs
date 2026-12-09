// Load and correctness under concurrency, against a throwaway server (never the real one: it writes reports).
//   PORT=3100 REPORTS_FILE=/tmp/x.jsonl node server/index.js     then     BASE=http://localhost:3100 node server/scripts/stress/load.mjs
const BASE = process.env.BASE ?? 'http://localhost:3100';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))]) : null; };
const stats = (ms) => `p50 ${q(ms, 0.5)} ms, p95 ${q(ms, 0.95)} ms, max ${q(ms, 1)} ms`;

async function call(path, body) {
  const t = performance.now();
  try {
    const res = await fetch(`${BASE}${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json().catch(() => null);
    return { status: res.status, json, ms: performance.now() - t };
  } catch (e) {
    return { status: 0, error: e.message, ms: performance.now() - t };
  }
}
/** Run tasks with at most `n` in flight. */
async function pool(tasks, n) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); } }));
  return out;
}
const count = (rs, s) => rs.filter((r) => r.status === s).length;
const report = [];
const say = (s) => { report.push(s); console.log(s); };

const PLACE = { name: 'Chital', lat: 21.74, lon: 71.23, district: 'Amreli', state: 'Gujarat' };
const SENT = ['do ghante tez baarish hui', 'aaj baarish nahi hui', 'bottle mein 3 nishaan', 'halki baarish hui', '30 mm baarish', 'aadha ghanta moosladhaar'];

// A. SSE listeners first, so they hear B.
const listeners = [];
const ctl = new AbortController();
for (let k = 0; k < 100; k++) {
  const l = { events: 0 };
  listeners.push(l);
  fetch(`${BASE}/api/events`, { signal: ctl.signal }).then(async (res) => {
    const dec = new TextDecoder();
    for await (const chunk of res.body) l.events += (dec.decode(chunk).match(/event: report/g) ?? []).length;
  }).catch(() => {});
}
await sleep(1500);

// B. 300 phones report at once (distinct phones): the overall cap is 120 a minute.
const t0 = performance.now();
const b = await pool(Array.from({ length: 300 }, (_, k) => () => call('/api/report',
  { text: SENT[k % SENT.length], lang: 'hi-IN', source: k % 3 ? 'field' : 'judge', device: `load-${k}-dev`, place: PLACE })), 50);
say(`B. 300 phones at once: ${count(b, 200)} accepted, ${count(b, 429)} refused by the per-minute cap, ${b.length - count(b, 200) - count(b, 429)} other. ${stats(b.filter((r) => r.status === 200).map((r) => r.ms))}. Wall ${Math.round(performance.now() - t0)} ms.`);
const parsed = b.filter((r) => r.status === 200).map((r) => r.json.report.rainMm);
say(`   Parsed amounts in the accepted reports: ${JSON.stringify(Object.fromEntries([...new Set(parsed)].map((v) => [v, parsed.filter((x) => x === v).length])))}`);
await sleep(1500);
const heard = listeners.map((l) => l.events);
say(`A. 100 live screens: each heard ${Math.min(...heard)}-${Math.max(...heard)} of ${count(b, 200)} new reports.`);
ctl.abort();

// C. Integrity: what the server lists equals what it accepted.
const real = await call('/api/reports/real?days=1');
say(`C. Stored and listed: ${real.json?.count} (accepted ${count(b, 200)}). Coordinates rounded: ${real.json?.reports.every((r) => Number.isInteger(Math.round(r.lat * 100)) && String(r.lat).split('.')[1]?.length <= 2)}.`);

// D. One phone sending fast: 5 a minute. (Wait out B's minute so the overall cap does not mix in.)
await sleep(61_000);
const d = [];
for (let k = 0; k < 8; k++) d.push(await call('/api/report', { text: 'halki baarish', lang: 'hi-IN', source: 'field', device: 'one-busy-phone', place: PLACE }));
say(`D. One phone, 8 reports in a row: ${count(d, 200)} accepted, ${count(d, 429)} refused (limit 5 a minute).`);

// E. Beat the Sabha: 500 phones vote at once, 150 change their mind, 50 vote twice.
const open = await call('/api/vote/open', {});
const id = open.json.round.id;
const choice = (k) => (k % 10 < 7 ? 'sow' : 'wait');
let want = { sow: 0, wait: 0 };
const e1 = await pool(Array.from({ length: 500 }, (_, k) => () => call('/api/vote', { roundId: id, choice: choice(k), voter: `voter-${k}-x` })), 100);
for (let k = 0; k < 500; k++) want[choice(k)]++;
const flip = (c) => (c === 'sow' ? 'wait' : 'sow');
const e2 = await pool(Array.from({ length: 150 }, (_, k) => () => call('/api/vote', { roundId: id, choice: flip(choice(k)), voter: `voter-${k}-x` })), 50);
for (let k = 0; k < 150; k++) { want[choice(k)]--; want[flip(choice(k))]++; }
const e3 = await pool(Array.from({ length: 50 }, (_, k) => () => call('/api/vote', { roundId: id, choice: flip(choice(k)), voter: `voter-${k}-x` })), 50);
const tally = (await call('/api/vote')).json.round.tally;
say(`E. 500 votes, 150 changed, 50 repeated: tally ${JSON.stringify(tally)}, expected ${JSON.stringify(want)} -> ${tally.sow === want.sow && tally.wait === want.wait ? 'EXACT' : 'WRONG'}. Vote ${stats(e1.map((r) => r.ms))}; errors ${[...e1, ...e2, ...e3].filter((r) => r.status !== 200).length}.`);
await call('/api/vote/reveal', {});
const late = await call('/api/vote', { roundId: id, choice: 'sow', voter: 'late-voter-1' });
say(`   A vote after the reveal: HTTP ${late.status} (refused as it should be: ${late.status === 409}).`);
await call('/api/vote/close', {});

// F. Questions keyless: 300 at once, mixed.
const ASK = ['kal baarish hogi?', 'PM kisan ka paisa kab aayega', 'gehun ka mandi bhav', 'moongfali kab boyen?', 'kapas mein keede', 'kem cho', 'jeera mein kaunsi dawa', 'pichhle hafte kitni baarish hui'];
const f = await pool(Array.from({ length: 300 }, (_, k) => () => call('/api/ask', { text: ASK[k % ASK.length], lang: 'hi-IN' })), 50);
say(`F. 300 questions, 50 at a time: ${count(f, 200)} answered, ${f.length - count(f, 200)} failed. ${stats(f.map((r) => r.ms))}.`);

// G. The Megh Sabha: the 2015 replay (cached data) and today's live verdict (forecast cached for an hour after the first).
const g1 = await pool(Array.from({ length: 60 }, () => () => call('/api/sabha', { farmerId: 'ramesh', crop: 'groundnut', question: 'sow', date: '2015-06-25' })), 20);
say(`G. 60 replay councils, 20 at a time: ${count(g1, 200)} ok. ${stats(g1.map((r) => r.ms))}. Same verdict every time: ${new Set(g1.map((r) => r.json?.referee?.advice)).size === 1}.`);
const g2 = await pool(Array.from({ length: 40 }, () => () => call('/api/sabha', { farmerId: 'ramesh', crop: 'jeera', question: 'sow' })), 20);
say(`   40 live councils for today, 20 at a time: ${count(g2, 200)} ok. ${stats(g2.map((r) => r.ms))}.`);

// H. Raining now, 20 at once.
const h = await pool(Array.from({ length: 20 }, () => () => call('/api/raining-now')), 20);
say(`H. 20 "raining now" at once: ${count(h, 200)} ok, live ${h.filter((r) => r.json?.live).length}. ${stats(h.map((r) => r.ms))}.`);
