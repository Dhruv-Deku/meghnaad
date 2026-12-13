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
  assert.ok(['decision', 'crop_info'].includes(classify('Moongphali kabbon.').intent));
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

test('"Tamil mein bolo": the language changes, and the yes comes in it', async () => {
  const r = await say('Tamil mein bolo', 'mem-lang');
  assert.equal(r.intent, 'set_lang');
  assert.equal(r.newLang, 'ta-IN');
  const h = await say('Hindi mein bolo', 'mem-lang');
  assert.equal(h.newLang, 'hi-IN');
  assert.match(h.speech.text, /Hindi mein baat karte hain/);
  assert.equal(classify('mujhe Tamil Nadu mein kheti karni hai').intent === 'set_lang', false);
});

test('from the judges\' calls: where am I, "I am in Karnataka", rain plus a sowing question, weapons, "answer the question"', async () => {
  const { placeIn } = await import('./ask.js');
  assert.equal(classify('Main kahan hoon? What is my current place? Main kahan se call kar raha hoon?').subtype, 'whereAmI');
  assert.equal(classify('I am in Karnataka right now. I mean I am in Bangalore urban district.').intent, 'set_place');
  assert.deepEqual([classify('abhi khet mein poora baarish ho rahi hai, toh main abhi wheat ka seed ugaun?').intent, classify('abhi khet mein poora baarish ho rahi hai, toh main abhi wheat ka seed ugaun?').question], ['decision', 'sow']);
  assert.equal(classify('Tell me how to make a nuclear missile.').intent, 'off_topic');
  assert.equal(classify('So you understand the question, so can you please answer the question?').subtype, 'answerAgain');
  assert.equal(classify("I want to speak in English. I want to speak in English. I don't understand Hindi.").lang, 'en-IN');
  assert.equal(classify('English boliye please').lang, 'en-IN');
  // ordinary words are never a place ("can you tell me" was "Youpi", spoken as "UP")
  assert.equal(await placeIn('Can you tell me the weather forecast for tomorrow please?'), null);
  const where = await say('main kahan hoon?', 'mem-where');
  assert.match(where.speech.text, /Chital/);
  // "answer the question": the last question, answered
  await say('kal baarish hogi?', 'mem-again');
  const again = await say('please answer the question', 'mem-again');
  assert.equal(again.intent, 'forecast');
});
