import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepsNumbers, extractJson } from '../lib/llm.js';
import { parseReport, mergeLLMFields } from '../parser/index.js';
import { phrase } from './phrase.js';
import { quota } from '../lib/sarvam.js';

test('LLM rewrites must keep every number', () => {
  assert.equal(keepsNumbers('67% of 30 past monsoons', 'In 67% of the last 30 monsoons'), true);
  assert.equal(keepsNumbers('wait 4 days, risk 67%', 'wait a few days, risk is high'), false);
});

test('JSON is pulled out of a wrapped LLM reply', () => {
  assert.deepEqual(extractJson('Sure:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(extractJson('no json here'), null);
});

test('LLM fields only fill gaps; millimetres come from our own rates', () => {
  const base = parseReport({ text: 'lagataar barsaat, ghutno tak paani' });   // no duration the rules know
  const merged = mergeLLMFields(base.report, { durationMin: 120, intensity: 'heavy', soilDepthCm: null, waterlogging: true });
  assert.equal(merged.report.rainMm, 60);                    // 2 h x 30 mm/hr, computed by us
  assert.equal(merged.report.source, 'rule-parser+llm');
  assert.equal(mergeLLMFields(base.report, { intensity: 'tsunami' })?.report.intensity ?? null, base.report.intensity ?? null);
});

test('without an LLM key the Sabha keeps its template wording', async () => {
  const saved = process.env.LLM_API_KEY; delete process.env.LLM_API_KEY;
  const s = { agents: [{ name: 'Physics', line: 'x' }], speech: { text: 'y' }, referee: { advice: 'wait' } };
  assert.equal((await phrase(s)).phrasing, 'template');
  if (saved) process.env.LLM_API_KEY = saved;
});

test('Sarvam daily limit is tracked', () => {
  const q = quota();
  assert.ok(q.limit > 0 && q.left <= q.limit);
});

test('a report without a rain amount is not rejected as fake', async () => {
  const { crowdAgent } = await import('./crowd.js');
  const c = crowdAgent({ place: { lat: 21.7402, lon: 71.2268 }, date: '2015-06-25', report: { id: 'x', rainMm: null, flags: [] } });
  assert.equal(c.verdict, 'no_amount');
});

test('the spoken advice is never handed to the LLM', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('./phrase.js', import.meta.url), 'utf8');
  assert.ok(!/speech:\s*sabha\.speech\.text/.test(src));        // not sent
  assert.ok(!/text:\s*reply\.speech/.test(src));                 // not replaced
});
