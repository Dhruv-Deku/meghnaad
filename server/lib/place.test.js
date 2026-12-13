import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from './ask.js';

// A stand-in for the AI: the place prompt and the sorting prompt both name Sasaram; the place search stays real.
async function withAI(fn) {
  const real = globalThis.fetch;
  const saved = process.env.LLM_API_KEY;
  process.env.LLM_API_KEY = 'test';
  const calls = [];
  globalThis.fetch = async (url, opts) => {
    if (!String(url).includes('/v1/messages')) return real(url, opts);
    const { system } = JSON.parse(opts.body);
    calls.push(system.startsWith('A farmer in India') ? 'place' : 'sort');
    const text = calls.at(-1) === 'place' ? '{"place": "Sasaram, Rohtas, Bihar"}' : '{"intent": "set_place", "place": "Sasaram, Rohtas, Bihar"}';
    return new Response(JSON.stringify({ content: [{ type: 'text', text }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try { return await fn(calls); } finally {
    globalThis.fetch = real;
    if (saved == null) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = saved;
  }
}

test('a new place in any words: the AI names it when the rules can\'t, and "which place?" takes any answer', async () => {
  await withAI(async (calls) => {
    // Words no rule knows: the AI sorts it as a place and names it.
    const a = await ask({ farmerId: 'place-test', text: 'ab hum log Sasaram ke paas shift ho gaye hain', lang: 'hi' });
    assert.equal(a.intent, 'set_place');
    assert.match(a.newPlace.village, /^Sasar[aā]m$/);
    assert.equal(a.newPlace.state, 'Bihar');
    // The rules hear "change my place" but no place: the AI is asked for it.
    const b = await ask({ farmerId: 'place-test', text: 'mera jila badal do please', lang: 'hi' });
    assert.ok(calls.includes('place'), `AI calls: ${calls}`);
    assert.match(b.newPlace?.village ?? '', /^Sasar[aā]m$/);
  });
  // After "which place?", a lone name is the place, even a small one with no population on record.
  const asked = await ask({ farmerId: 'place-test', text: 'Chital', lang: 'hi', context: { intent: 'set_place', askedPlace: true } });
  assert.equal(asked.intent, 'set_place');
  assert.equal(asked.newPlace.village, 'Chital');
  // No place anywhere, no AI: "which place?", and the next turn knows it was asked.
  const where = await ask({ farmerId: 'place-test', text: 'jila badal do', lang: 'hi' });
  assert.equal(where.newPlace, undefined);
  assert.equal(where.context.askedPlace, true);
});
