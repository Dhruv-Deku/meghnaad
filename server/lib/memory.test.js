import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { ask, classify } from './ask.js';
import { recall, recent, resetMemory } from './memory.js';

beforeEach(() => resetMemory());
const say = (text, farmerId = 'mem-test') => ask({ farmerId, text, lang: 'hi-IN', place: { village: 'Chital', lat: 21.73651, lon: 71.20119 } });

test('the name a farmer gives is remembered, used, and asked back; "what did I ask?" is answered from memory', async () => {
  assert.match((await say('mera naam kya hai?')).speech.text, /naam nahi bataya/);
  assert.match((await say('mera naam Suresh hai')).speech.text, /Namaste Suresh ji/);
  assert.match((await say('mera naam kya hai?')).speech.text, /Aap Suresh ji hain/);
  assert.match((await say('kal baarish hogi?')).speech.text, /^Suresh bhai/);            // addressed by name now
  assert.match((await say('maine pehle kya poocha tha?')).speech.text, /kal baarish hogi/);
  // A cry for help is never kept, not even that it happened.
  assert.equal((await say('mujhe marna hai')).intent, 'safety');
  assert.match((await say('maine pehle kya poocha tha?')).speech.text, /kal baarish hogi/);
  assert.ok(!recall('mem-test').turns.some((t) => /marna/.test(t.said)));
  // Small talk and "what did I ask?" are not questions to remember: the weather question is what was asked.
  assert.deepEqual(recent('mem-test', 3).map((t) => t.said), ['kal baarish hogi?']);
});

test('the demo farmer keeps his own name; someone who chose their own place stays "Kisan" until they say a name', async () => {
  const demo = await ask({ farmerId: 'ramesh', text: 'mera naam kya hai?', lang: 'hi-IN' });
  assert.match(demo.speech.text, /Aap Ramesh ji hain/);
  const other = await say('kal baarish hogi?', 'mem-other');
  assert.match(other.speech.text, /^Kisan bhai/);
});

test('the AI hears the conversation so far: "usko kya khilaun?" comes with what was said before', async () => {
  const real = globalThis.fetch;
  const saved = process.env.LLM_API_KEY;
  process.env.LLM_API_KEY = 'test';
  const sent = [];
  globalThis.fetch = async (url, opts) => {
    if (!String(url).includes('/v1/messages')) return real(url, opts);
    sent.push(JSON.parse(JSON.parse(opts.body).messages[0].content));
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"intent": "handoff"}' }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    await say('meri bhains doodh kam de rahi hai');
    await say('usko kya khilaun?');
    const last = sent.at(-1);
    assert.ok(last.RECENT_CONVERSATION?.some((t) => /bhains/.test(t.farmer)), JSON.stringify(last).slice(0, 300));
  } finally {
    globalThis.fetch = real;
    if (saved == null) delete process.env.LLM_API_KEY; else process.env.LLM_API_KEY = saved;
  }
});

test('phone-call endings and slips: "Aur parson." follows the forecast, "Kal barson ki." is the forecast, "boun?" is fixed', () => {
  const ctx = { intent: 'forecast', subtype: 'rain', when: 'tomorrow' };
  assert.equal(classify('Aur parson.', ctx).when, 'dayAfter');
  assert.equal(classify('Kal barson ki.').intent, 'forecast');
  for (const s of ['Kal barshik hogi kya?', 'Kal barasat hogi kya?', 'kal barsik hogi']) assert.equal(classify(s).intent, 'forecast', s);
  assert.equal(classify('Moongphali bond kya?').intent, 'decision');
  assert.equal(classify('do barson ki mehnat').intent, 'unknown');
});

test('goodbyes in the English speech-to-text makes of other languages are goodbyes', () => {
  for (const s of ['Thank you. I am leaving.', 'Thank you, I will go and come back.', "Thank you. I'll leave.", 'Thank you, I will be going.']) assert.equal(classify(s).intent, 'done', s);
  assert.notEqual(classify('I am leaving the field fallow this year, what should I do?').intent, 'done');
});

test('the helpline number once: a second "not understood" is a short question back', async () => {
  const first = await say('xyzzy plugh frobnicate', 'mem-help');
  assert.match(first.speech.text, /1800-180-1551/);
  const second = await say('xyzzy plugh frobnicate again', 'mem-help');
  assert.match(second.speech.text, /Kaunsi fasal ya pashu ki baat hai/);
  assert.ok(!/1800-180-1551/.test(second.speech.text));
});
