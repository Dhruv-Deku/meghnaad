import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { attachLineStream, setStreamForTest, wavOf, pcmOf, lineTurns, resetTurns, topicOf } from './linestream.js';
import { resetLine, lineStatus, lineDefaultPlace } from './exotel.js';
import { resetPhones } from './phone.js';
import { realReports } from './reports.js';
import { resetMemory } from './memory.js';

const KEY = 'test-hook-key';
let server, port;
const said = [];
let heardText = 'do ghante tez baarish hui';

// 8 kHz, 16-bit: a tone is "speech", zeros are silence.
const tone = (ms, amp = 4000) => { const n = (8000 * ms) / 1000; const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(amp * Math.sin(i / 3)), i * 2); return b; };
const quiet = (ms) => Buffer.alloc((8000 * ms) / 1000 * 2);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

before(async () => {
  process.env.EXOTEL_HOOK_KEY = KEY;
  await lineDefaultPlace();          // the village tables load once, before any call
  setStreamForTest({ pace: 1, stt: async () => ({ transcript: heardText }), tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
  server = createServer((_q, s) => s.end());
  attachLineStream(server);
  await new Promise((r) => server.listen(0, r));
  port = server.address().port;
});
after(() => server.close());
beforeEach(() => { said.length = 0; resetLine(); resetPhones(); resetMemory(); });

function call(path = `/api/phone/exotel/${KEY}/stream`) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  const got = [];
  ws.onmessage = (m) => got.push(JSON.parse(m.data));
  return { ws, got, open: new Promise((r, no) => { ws.onopen = r; ws.onerror = no; }) };
}
const send = (ws, obj) => ws.send(JSON.stringify(obj));
const speak = async (ws, pcm) => { for (let i = 0; i < pcm.length; i += 3200) { send(ws, { event: 'media', stream_sid: 'S1', media: { payload: pcm.subarray(i, i + 3200).toString('base64') } }); } };
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn() && Date.now() - t < ms) await wait(20); return fn(); };

test('a wrong key is refused before any audio flows', async () => {
  const c = call('/api/phone/exotel/nope/stream');
  await assert.rejects(c.open);
});

test('greets when asked, hears a spoken report after a pause, files it and answers in the same call', async () => {
  const c = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
  await c.open;
  send(c.ws, { event: 'connected' });
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', call_sid: 'C1', from: '09876543210', media_format: { encoding: 'raw', sample_rate: '8000' } } });
  assert.ok(await until(() => said.includes('Namaste ji! Main Meghnaad hoon, aapka kheti ka saathi.') && said.some((t) => /kuch bhi poochhiye/.test(t)), 8000), 'the hello, then the welcome');
  await wait(600);                                     // the greeting has played: the line listens again
  await speak(c.ws, Buffer.concat([quiet(200), tone(900), quiet(1000)]));
  assert.ok(await until(() => said.some((t) => /Chital ki khabar darj/.test(t))), `answer spoken; said: ${said.join(' | ')}`);
  assert.ok(!said.some((t) => /Megh Sabha/.test(t)), 'no Megh Sabha line for a rain report');
  assert.ok(c.got.some((m) => m.event === 'media' && m.stream_sid === 'S1' && Buffer.from(m.media.payload, 'base64').length % 320 === 0));
  assert.ok(realReports({ days: 1 }).some((r) => r.channel === 'phone_call'));
  assert.equal(lineStatus().live.heard, 1);
  c.ws.close();
});

test('a cough is not a turn; a key press of 2 is a heavy-rain report', async () => {
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  await speak(c.ws, Buffer.concat([tone(120), quiet(1000)]));
  await wait(200);
  assert.ok(!said.some((t) => /darj|samajh/.test(t)), 'nothing answered for a 120 ms sound');
  send(c.ws, { event: 'dtmf', stream_sid: 'S1', dtmf: { digit: '2' } });
  assert.ok(await until(() => said.some((t) => /tez baarish darj/.test(t))));
  c.ws.close();
});

test('nothing understood: the caller is asked to say it again', async () => {
  heardText = '';
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  await speak(c.ws, Buffer.concat([tone(800), quiet(1000)]));
  assert.ok(await until(() => said.some((t) => /samajh nahi aaya/.test(t))));
  heardText = 'do ghante tez baarish hui';
  c.ws.close();
});

test('speech while it is still thinking is kept and answered next; a slow answer gets a filler that names the topic', async () => {
  let n = 0;
  setStreamForTest({ filler: 50, slow: 400, stt: async () => { const first = n++ === 0; await wait(300); return { transcript: first ? 'meri bhains bimar hai main kya karoon' : 'kal baarish hogi?' }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  await speak(c.ws, Buffer.concat([tone(800), quiet(900)]));
  await speak(c.ws, Buffer.concat([tone(800), quiet(900)]));
  try {
    assert.ok(await until(() => said.some((t) => /pakka jawab/.test(t)) && said.some((t) => /kal baarish ki/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.ok(said.findIndex((t) => /pakka jawab/.test(t)) < said.findIndex((t) => /kal baarish ki/.test(t)), 'answered in the order spoken');
    assert.ok(said.includes('Achha, pashu ke baare mein dekh raha hoon.'), `said: ${said.join(' | ')}`);
    assert.ok(!said.some((t) => /Megh Sabha/.test(t)));
  } finally {
    setStreamForTest({ filler: 1000, slow: 0, stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('talking over MEGHNAAD stops it, even a short word with dips in it, and the first word still reaches speech-to-text', async () => {
  let heardBytes = 0;
  const shortTts = async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; };
  setStreamForTest({ pace: 200, tts: async (text) => { said.push(text); return { audio: wavOf(quiet(4000)) }; },
    stt: async (wav) => { heardBytes = wav.length; return { transcript: 'ruko ek minute' }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  try {
    assert.ok(await until(() => said.length > 0));      // the hello is playing, for 4 s
    await wait(300);
    // "ruko ek minute" over the bot: loud 60 ms, a 20 ms dip, again: never 10 loud frames in a row.
    const word = Buffer.concat(Array.from({ length: 12 }, () => Buffer.concat([tone(60), quiet(20)])));
    await speak(c.ws, Buffer.concat([word, quiet(1000)]));
    assert.ok(await until(() => c.got.some((m) => m.event === 'clear')), 'the bot stopped talking');
    assert.ok(await until(() => said.some((t) => /main ruka hoon/.test(t))), `said: ${said.join(' | ')}`);
    assert.ok(heardBytes >= 44 + word.length, `the whole word reached speech-to-text (${heardBytes} bytes)`);
  } finally {
    setStreamForTest({ pace: 1, tts: shortTts, stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('small talk is answered at once, without a filler or "anything else?"; only a clear sowing question names the Megh Sabha', async () => {
  resetTurns();
  const lines = ['kaise ho', 'Meghnaad hai?', 'dhanyavaad', 'moongfali boun?'];
  let n = 0;
  setStreamForTest({ filler: 50, slow: 400, stt: async () => ({ transcript: lines[n++] }) });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  try {
    for (let i = 0; i < lines.length; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(900)])); await wait(150); }
    assert.ok(await until(() => lineTurns().length === 4, 8000), `turns: ${JSON.stringify(lineTurns())}`);
    const turns = lineTurns().reverse();
    assert.deepEqual(turns.map((t) => t.rules), ['greet', 'greet', 'done', 'decision']);
    assert.deepEqual(turns.map((t) => t.heard), lines);
    assert.ok(turns.slice(0, 3).every((t) => t.filler === null), 'no filler for small talk');
    assert.match(turns[3].filler, /Megh Sabha/);
    assert.ok(said.some((t) => /^Main badhiya hoon, Kisan bhai! Aap sunaiye/.test(t) && !/Aur kuch/.test(t)), `said: ${said.join(' | ')}`);
    assert.ok(said.some((t) => /main Meghnaad\. Boliye/.test(t)));
    assert.ok(said.some((t) => /theek hai ji/.test(t)));
    assert.equal(said.filter((t) => /Megh Sabha/.test(t)).length, 1);
  } finally {
    setStreamForTest({ filler: 1000, slow: 0, stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('the call log never keeps a cry for help', async () => {
  resetTurns();
  setStreamForTest({ stt: async () => ({ transcript: "I don't want to live anymore" }) });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  try {
    await speak(c.ws, Buffer.concat([tone(800), quiet(900)]));
    assert.ok(await until(() => lineTurns().length === 1));
    assert.equal(lineTurns()[0].heard, '(not stored)');
    assert.ok(await until(() => said.some((t) => /14416/.test(t))));
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('the caller steers the call: again, slower, English; other languages get a polite answer; bye ends the call', async () => {
  resetTurns();
  const lines = [['kal baarish hogi?', 'hi-IN'], ['phir se bolo', 'hi-IN'], ['dheere bolo', 'hi-IN'], ['Will it rain tomorrow?', 'en-IN'], ['Naale male barutta?', 'kn-IN'], ['Dhanyavaad, bye', 'hi-IN']];
  let n = 0;
  const paces = [];
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[n++]; return { transcript, languageCode }; },
    tts: async (text, _rate, lang, pace) => { said.push(text); paces.push([text, lang ?? null, pace ?? 1]); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  const closed = new Promise((r) => c.ws.addEventListener('close', r));
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  try {
    for (let i = 0; i < lines.length; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(900)])); await wait(250); }
    assert.ok(await until(() => lineTurns().length === 6, 15000), `turns: ${JSON.stringify(lineTurns().map((x) => [x.rules, x.heard]))} n=${n} said: ${said.join(" | ")}`);
    const kinds = lineTurns().reverse().map((x) => x.rules);
    assert.deepEqual(kinds, ['forecast', 'repeat', 'slower', 'forecast', 'other_language', 'done']);
    assert.ok(said.some((x) => /^Ji, phir se\. Kisan bhai, Chital mein kal baarish/.test(x)), `said: ${said.join(' | ')}`);
    assert.ok(paces.some(([x, , p]) => /dheere bolta hoon/.test(x) && p === 0.8), 'slower: pace 0.8');
    assert.ok(paces.some(([x, lang]) => /tomorrow/i.test(x) && lang === 'en-IN'), `english: ${JSON.stringify(paces.slice(-4))}`);
    assert.ok(said.some((x) => /Hindi aur English/.test(x)));
    assert.ok(said.some((x) => /Kabhi bhi call kijiye|Call any time/.test(x)));
    assert.ok(await Promise.race([closed.then(() => true), wait(3000).then(() => false)]), 'the call ends after goodbye');
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
    c.ws.close();
  }
});

test('WAV in and out: the PCM survives the header', () => {
  const pcm = tone(50);
  assert.deepEqual(pcmOf(wavOf(pcm)), pcm);
});

test('the filler names the right topic: "ho gaya" is not a cow, "bijli" is not seed', () => {
  assert.equal(topicOf('Tractor kharab ho gaya, kya karoon?'), 'machine ke baare mein');
  assert.equal(topicOf('meri gaay doodh nahi de rahi'), 'pashu ke baare mein');
  assert.equal(topicOf('bhainson ko kya khilaun'), 'pashu ke baare mein');
  assert.equal(topicOf('sab kuch kharab ho gai'), null);
  assert.equal(topicOf('bijli nahi aa rahi'), null);
  assert.equal(topicOf('gehun mein khaad kab daalun'), 'kheti ke baare mein');
});

test('a bare place name is not English: "Sasaram Rohtas Bihar" moves the caller and the answer stays in Hindi', async () => {
  setStreamForTest({ stt: async () => ({ transcript: 'Sasaram Rohtas Bihar.', languageCode: 'en-IN' }) });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1000)]));
    assert.ok(await until(() => said.some((t) => /ab aapki jagah Sasar/.test(t)), 8000), `said: ${said.join(' | ')}`);
    assert.ok(!said.some((t) => /your place is now/.test(t)));
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('a caller who rang before is greeted by name, with what they asked last time', async () => {
  const from = '09811111111';
  const lines = ['mera naam Suresh hai', 'kal baarish hogi?'];
  let n = 0;
  setStreamForTest({ stt: async () => ({ transcript: lines[Math.min(n++, lines.length - 1)] }) });
  try {
    let c = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
    await c.open;
    send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from } });
    assert.ok(await until(() => said.some((t) => /kuch bhi poochhiye/.test(t)), 8000), 'a new caller hears what can be asked');
    await wait(300);
    for (let i = 0; i < 2; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(1000)])); await wait(300); }
    assert.ok(await until(() => said.some((t) => /kal baarish ki/.test(t)), 8000), `said: ${said.join(' | ')}`);
    c.ws.close();
    await wait(200);
    said.length = 0;
    c = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
    await c.open;
    send(c.ws, { event: 'start', stream_sid: 'S2', start: { stream_sid: 'S2', from } });
    assert.ok(await until(() => said.includes('Namaste Suresh ji! Meghnaad bol raha hoon.'), 8000), `said: ${said.join(' | ')}`);
    assert.ok(await until(() => said.some((t) => /Pichhli baar aapne mausam ke baare mein poocha tha/.test(t)), 8000), `said: ${said.join(' | ')}`);
    c.ws.close();
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
  }
});

test('speech-to-text unreachable: one more try, then an honest network line, never "speak slowly"', async () => {
  let tries = 0;
  setStreamForTest({ stt: async () => { tries += 1; throw new Error('fetch failed'); } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1000)]));
    assert.ok(await until(() => said.some((t) => /network ki dikkat/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.equal(tries, 2);
    assert.ok(!said.some((t) => /dheere boliye/.test(t)));
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('quiet on the line: it asks once if the caller is still there, then says goodbye and hangs up', async () => {
  setStreamForTest({ idle: 400, idleBye: 900 });
  const c = call();
  await c.open;
  let closed = false;
  c.ws.addEventListener('close', () => { closed = true; });
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  try {
    assert.ok(await until(() => said.some((t) => /Kya aap line par hain/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.ok(await until(() => said.some((t) => /aap vyast hain/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.ok(await until(() => closed, 4000), 'the call ended');
  } finally {
    setStreamForTest({ idle: 12000, idleBye: 15000 });
  }
});
