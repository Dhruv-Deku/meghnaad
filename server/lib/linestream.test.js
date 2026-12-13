import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { attachLineStream, setStreamForTest, wavOf, pcmOf, lineTurns, resetTurns, topicOf, isEcho } from './linestream.js';
import { resetLine, lineStatus, lineDefaultPlace } from './exotel.js';
import { resetPhones } from './phone.js';
import { realReports } from './reports.js';
import { resetMemory } from './memory.js';
import { remindersFor, resetReminders } from './reminders.js';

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
  await speak(c.ws, Buffer.concat([quiet(200), tone(900), quiet(1300)]));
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
  await speak(c.ws, Buffer.concat([tone(120), quiet(1300)]));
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
  await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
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
  await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
  await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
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
    await speak(c.ws, Buffer.concat([word, quiet(1300)]));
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
    // each one after the last is answered (said while MEGHNAAD is busy, they would be put together: next test)
    for (let i = 0; i < lines.length; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(1300)])); await until(() => lineTurns().length === i + 1, 4000); await wait(100); }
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
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => lineTurns().length === 1));
    assert.equal(lineTurns()[0].heard, '(not stored)');
    assert.ok(await until(() => said.some((t) => /14416/.test(t))));
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('the caller steers the call: again, slower, English; Kannada is answered in Kannada; bye ends the call', async () => {
  resetTurns();
  const lines = [['kal baarish hogi?', 'hi-IN'], ['phir se bolo', 'hi-IN'], ['dheere bolo', 'hi-IN'], ['Will it rain tomorrow?', 'en-IN'], ['Naale male barutta?', 'kn-IN'], ['Dhanyavaad, bye', 'hi-IN']];
  let n = 0;
  const paces = [];
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[n++]; return { transcript, languageCode }; },
    sttIn: async (_wav, lang) => ({ transcript: lang === 'kn-IN' ? 'Will it rain tomorrow?' : '' }), translate: async (text, target) => `[${target}] ${text}`,
    tts: async (text, _rate, lang, pace) => { said.push(text); paces.push([text, lang ?? null, pace ?? 1]); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  const closed = new Promise((r) => c.ws.addEventListener('close', r));
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  await wait(100);
  try {
    for (let i = 0; i < lines.length; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(1300)])); await wait(250); }
    assert.ok(await until(() => lineTurns().length === 6, 15000), `turns: ${JSON.stringify(lineTurns().map((x) => [x.rules, x.heard]))} n=${n} said: ${said.join(" | ")}`);
    const kinds = lineTurns().reverse().map((x) => x.rules);
    assert.deepEqual([...kinds.slice(0, 4), kinds[5]], ['forecast', 'repeat', 'slower', 'forecast', 'done']);
    assert.equal(lineTurns().reverse()[4].intent, 'forecast', 'understood from the English speech-to-text made of it');
    assert.ok(said.some((x) => /^Ji, phir se\. Kisan bhai, Chital mein kal baarish/.test(x)), `said: ${said.join(' | ')}`);
    assert.ok(paces.some(([x, , p]) => /dheere bolta hoon/.test(x) && p === 0.8), 'slower: pace 0.8');
    assert.ok(paces.some(([x, lang]) => /tomorrow/i.test(x) && lang === 'en-IN'), `english: ${JSON.stringify(paces.slice(-4))}`);
    assert.ok(paces.some(([x, lang]) => /^\[kn-IN\]/.test(x) && lang === 'kn-IN'), `kannada: ${JSON.stringify(paces.slice(-4))}`);
    assert.ok(said.some((x) => /Kabhi bhi call kijiye|Call any time/.test(x)));
    assert.ok(await Promise.race([closed.then(() => true), wait(3000).then(() => false)]), 'the call ends after goodbye');
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text, tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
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
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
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
    for (let i = 0; i < 2; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(1300)])); await wait(300); }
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
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => said.some((t) => /network ki dikkat/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.equal(tries, 2);
    assert.ok(!said.some((t) => /dheere boliye/.test(t)));
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('quiet on the line: one gentle "main yahin hoon", then a goodbye and the call ends (no string of "are you there?")', async () => {
  setStreamForTest({ idle: 400, idleBye: 900 });
  const c = call();
  await c.open;
  let closed = false;
  c.ws.addEventListener('close', () => { closed = true; });
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09876543210' } });
  try {
    assert.ok(await until(() => said.some((t) => /Main yahin hoon/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.ok(await until(() => said.some((t) => /abhi ke liye namaste/.test(t)), 4000), `said: ${said.join(' | ')}`);
    assert.equal(said.filter((t) => /Main yahin hoon/.test(t)).length, 1, 'asked once');
    assert.ok(await until(() => closed, 4000), 'the call ended');
  } finally {
    setStreamForTest({ idle: 60000, idleBye: 180000 });
  }
});

test('a Tamil caller is understood (speech-to-text straight into English), answered in Tamil, and greeted in Tamil on the next call', async () => {
  const from = '09822222222';
  const spoken = [];
  setStreamForTest({ stt: async () => ({ transcript: 'naalaikku mazhai varuma', languageCode: 'ta-IN' }),
    sttIn: async () => ({ transcript: 'Will it rain tomorrow?' }), translate: async (text, target) => `[${target}] ${text}`,
    tts: async (text, _rate, lang) => { said.push(text); spoken.push([text, lang]); return { audio: wavOf(quiet(100)) }; } });
  try {
    let c = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
    await c.open;
    send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from } });
    assert.ok(await until(() => said.some((t) => /apni bhasha mein bhi/.test(t)), 8000), 'the welcome says any language is fine');
    await wait(300);
    spoken.length = 0;                     // the Hindi welcome is for every new caller; the answers are what count
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([t, lang]) => lang === 'ta-IN' && /^\[ta-IN\].*rain/i.test(t)), 8000), `spoken: ${JSON.stringify(spoken.slice(-3))}`);
    assert.equal(lineTurns()[0].intent, 'forecast');
    assert.ok(!spoken.some(([t]) => /achha|boliye/i.test(t)), 'no Hindi line for a Tamil caller');
    c.ws.close();
    await wait(200);
    spoken.length = 0;
    c = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
    await c.open;
    send(c.ws, { event: 'start', stream_sid: 'S2', start: { stream_sid: 'S2', from } });
    assert.ok(await until(() => spoken.length >= 2, 8000), 'the greeting');
    assert.ok(spoken.slice(0, 2).every(([t, lang]) => lang === 'ta-IN' && /^\[ta-IN\]/.test(t)), `greeting: ${JSON.stringify(spoken.slice(0, 2))}`);
    c.ws.close();
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text,
      tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
  }
});

test('Marathi with one shared word ("ka") is Marathi; Hindi that the detector calls Marathi stays Hindi', async () => {
  const lines = [['Udya paaus padel ka?', 'mr-IN'], ['kal baarish hogi kya', 'mr-IN']];
  let n = 0;
  const spoken = [];
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[Math.min(n++, 1)]; return { transcript, languageCode }; },
    sttIn: async () => ({ transcript: 'उद्या पाऊस पडेल का?' }), translate: async (text, target) => `[${target}] ${text}`,
    tts: async (text, _rate, lang) => { said.push(text); spoken.push([text, lang ?? 'hi-IN']); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09833333333' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([, lang]) => lang === 'mr-IN'), 8000), `spoken: ${JSON.stringify(spoken)}`);
    spoken.length = 0;
    await wait(300);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([t, lang]) => lang === 'hi-IN' && /kal baarish ki/.test(t)), 8000), `spoken: ${JSON.stringify(spoken)}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text,
      tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
    c.ws.close();
  }
});

test('"thank you" from a caller in another language keeps the call in that language', async () => {
  const lines = [['naalaikku mazhai varuma', 'ta-IN'], ['Thank you.', 'en-IN']];
  let n = 0;
  const spoken = [];
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[Math.min(n++, 1)]; return { transcript, languageCode }; },
    sttIn: async () => ({ transcript: 'Will it rain tomorrow?' }), translate: async (text, target) => `[${target}] ${text}`,
    tts: async (text, _rate, lang) => { said.push(text); spoken.push([text, lang ?? 'hi-IN']); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09844444444' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([, lang]) => lang === 'ta-IN'), 8000));
    spoken.length = 0;
    await wait(300);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.length > 0, 8000));
    assert.ok(spoken.every(([, lang]) => lang === 'ta-IN'), `spoken: ${JSON.stringify(spoken)}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text,
      tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
    c.ws.close();
  }
});

test('Marathi that the detector calls Hindi is understood from its English, and answered in Hindi', async () => {
  const spoken = [];
  setStreamForTest({ stt: async () => ({ transcript: 'Udya paaus padel ka?', languageCode: 'hi-IN' }), sttIn: async () => ({ transcript: 'Will it rain tomorrow?' }),
    tts: async (text, _rate, lang) => { said.push(text); spoken.push([text, lang ?? 'hi-IN']); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09855555555' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([t, lang]) => lang === 'hi-IN' && /kal baarish ki/.test(t)), 8000), `spoken: ${JSON.stringify(spoken)}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
    c.ws.close();
  }
});

test('a goodbye in Tamil ("nandri, poi varugiren") ends the call, never a farm answer', async () => {
  const lines = [['naalaikku mazhai varuma', 'ta-IN', 'Will it rain tomorrow?'], ['Nandri, poi varugiren', 'ta-IN', 'Thank you, I will be going.']];
  let n = 0, m = 0;
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[Math.min(n++, 1)]; return { transcript, languageCode }; },
    sttIn: async () => ({ transcript: lines[Math.min(m++, 1)][2] }), translate: async (text, target) => `[${target}] ${text}` });
  const c = call();
  await c.open;
  const closed = new Promise((r) => c.ws.addEventListener('close', r));
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09866666666' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    await wait(600);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await Promise.race([closed.then(() => true), wait(5000).then(() => false)]), `the call ends; said: ${said.join(' | ')}`);
    assert.ok(!said.some((t) => /Call Cent|Kisan Call/i.test(t)), `said: ${said.join(' | ')}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text });
  }
});

test('said while MEGHNAAD is busy: put together and answered once; a much quieter voice nearby is not answered', async () => {
  resetTurns();
  let calls = 0;
  setStreamForTest({ slow: 1200, stt: async () => { calls += 1; return { transcript: calls === 1 ? 'kal baarish hogi?' : 'aur parso?' }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09877777777' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));             // answered (slowly)
    await wait(200);
    await speak(c.ws, Buffer.concat([tone(600), quiet(1300)]));             // two more while it is busy:
    await speak(c.ws, Buffer.concat([tone(600), quiet(1300)]));             // one question, one answer
    assert.ok(await until(() => lineTurns().length === 2, 8000), `turns: ${JSON.stringify(lineTurns().map((t) => t.heard))}`);
    await wait(500);
    assert.equal(calls, 2, 'one speech-to-text for the two pieces said while busy');
    assert.equal(lineTurns().length, 2);
    // a voice a quarter as loud as the caller (loud enough to be speech): someone talking nearby
    await speak(c.ws, Buffer.concat([tone(800, 1000), quiet(1300)]));
    await wait(1500);
    assert.equal(calls, 2, 'the quiet voice was not sent to speech-to-text');
  } finally {
    setStreamForTest({ slow: 0, stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('a short burst heard as another language in a noisy hall does not switch the call; the same language twice does', async () => {
  const spoken = [];
  setStreamForTest({ stt: async () => ({ transcript: 'Athu cheyyathirikkunnathaanu', languageCode: 'ml-IN' }), sttIn: async () => ({ transcript: 'Will it rain tomorrow?' }),
    translate: async (text, target) => `[${target}] ${text}`,
    tts: async (text, _rate, lang) => { said.push(text); spoken.push([text, lang ?? 'hi-IN']); return { audio: wavOf(quiet(100)) }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09888888888' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([t]) => /kal baarish ki/.test(t)), 8000), `first: answered in Hindi from its English; spoken: ${JSON.stringify(spoken)}`);
    assert.ok(spoken.every(([, lang]) => lang === 'hi-IN'), `spoken: ${JSON.stringify(spoken)}`);
    spoken.length = 0;
    await wait(300);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => spoken.some(([, lang]) => lang === 'ml-IN'), 8000), `second time: Malayalam; spoken: ${JSON.stringify(spoken)}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }), sttIn: async () => ({ transcript: '' }), translate: async (text) => text,
      tts: async (text) => { said.push(text); return { audio: wavOf(quiet(100)) }; } });
    c.ws.close();
  }
});

test('"Mera ek." then the rest of the sentence: heard together as one question, no "haan ji, boliye" in between', async () => {
  resetTurns();
  let calls = 0;
  setStreamForTest({ stt: async () => { calls += 1; return { transcript: calls === 1 ? 'Mera ek.' : 'Mera ek mitra hai, kal baarish hogi?' }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09899999999' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(500), quiet(1300)]));
    await wait(400);
    await speak(c.ws, Buffer.concat([tone(900), quiet(1300)]));
    assert.ok(await until(() => lineTurns().length >= 1, 8000));
    await wait(800);
    const turns = lineTurns();
    assert.equal(turns.length, 1, `turns: ${JSON.stringify(turns.map((x) => [x.heard, x.intent]))}`);
    assert.equal(turns[0].intent, 'forecast');
    assert.ok(!said.some((x) => /kya poochna hai/.test(x)), `said: ${said.join(' | ')}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('a steady hum (tractor, pump) under the caller: the floor follows it and the sentence still ends and is answered', async () => {
  resetTurns();
  const hum = (ms, amp = 1200) => { const n = (8000 * ms) / 1000; const b = Buffer.alloc(n * 2); for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(amp * Math.sin((2 * Math.PI * 100 * i) / 8000)), i * 2); return b; };
  const mix = (a, b) => { const o = Buffer.alloc(Math.max(a.length, b.length)); for (let i = 0; i + 1 < o.length; i += 2) o.writeInt16LE(Math.max(-32768, Math.min(32767, (i < a.length ? a.readInt16LE(i) : 0) + (i < b.length ? b.readInt16LE(i) : 0))), i); return o; };
  // speech-to-text hears nothing in a hum, and the words when the voice is there (its peaks are far above the hum's)
  const peak = (wav) => { let m = 0; for (let i = 44; i + 1 < wav.length; i += 2) m = Math.max(m, Math.abs(wav.readInt16LE(i))); return m; };
  setStreamForTest({ stt: async (wav) => ({ transcript: peak(wav) > 3000 ? 'kal baarish hogi?' : '' }) });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09812121212' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([hum(3000), mix(tone(800), hum(800)), hum(1600)]));
    const mine = () => lineTurns().filter((x) => x.heard === 'kal baarish hogi?');
    assert.ok(await until(() => mine().length >= 1, 6000), 'answered although the hum never stops');
    await wait(500);
    assert.equal(mine().length, 1, 'once');
    assert.equal(mine()[0].intent, 'forecast');
    assert.ok(!lineTurns().some((x) => x.heard === ''), 'the hum itself was never answered');
  } finally { setStreamForTest({ stt: async () => ({ transcript: heardText }) }); c.ws.close(); }
});

test("MEGHNAAD's own words heard back (a speakerphone) are its echo, not a question", () => {
  const said = ['Kisan bhai, Chital mein kal baarish ki ummeed nahi hai.', 'theek hai ji. Aur kuch poochhna ho to boliye.'];
  assert.equal(isEcho('Aur kuch poochhna ho toh boliye', said), true);
  assert.equal(isEcho('Thoda theek hai ji, aur kuch poochhna ho to boliye', said), true);
  assert.equal(isEcho('Kal baarish hogi kya?', said), false);
  assert.equal(isEcho('Meri bhains bimar hai', said), false);
  assert.equal(isEcho('haan ji', said), false);                      // too short to tell
});

test('"parso subah yaad dilana": MEGHNAAD promises a call-back and keeps it; "aur kuch poochhna ho" is said once a call', async () => {
  resetReminders();
  const lines = ['kal baarish hogi?', 'aur parso?', 'mujhe parso subah yaad dilana spray ke liye'];
  let n = 0;
  setStreamForTest({ stt: async () => ({ transcript: lines[Math.min(n++, lines.length - 1)] }) });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09813131313' } });
  try {
    await wait(100);
    for (let i = 0; i < lines.length; i += 1) { await speak(c.ws, Buffer.concat([tone(800), quiet(1300)])); await until(() => n > i && said.length > 0, 4000); await wait(600); }
    assert.ok(await until(() => said.some((x) => /parso subah 8 baje aapko call karke yaad dila dunga/.test(x)), 6000), `said: ${said.join(' | ')}`);
    assert.equal(remindersFor('9813131313').length, 1, 'the call-back is kept');
    assert.equal(remindersFor('9813131313')[0].what, 'spray');
    assert.equal(said.filter((x) => /Aur kuch poochhna ho to boliye/.test(x)).length, 1, `once; said: ${said.join(' | ')}`);
    // the next call opens with the promise
    c.ws.close();
    await wait(200);
    said.length = 0;
    const c2 = call(`/api/phone/exotel/${KEY}/stream?greet=1`);
    await c2.open;
    send(c2.ws, { event: 'start', stream_sid: 'S2', start: { stream_sid: 'S2', from: '09813131313' } });
    assert.ok(await until(() => said.some((x) => /Jaisa kaha tha, parso subah 8 baje main aapko spray ke liye call karunga/.test(x)), 8000), `said: ${said.join(' | ')}`);
    c2.ws.close();
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});

test('"say that in English, I did not understand": the last question is answered again, in English', async () => {
  const lines = [['kal baarish hogi?', 'hi-IN'], ['Can you say that in English? I did not understand.', 'en-IN']];
  let n = 0;
  setStreamForTest({ stt: async () => { const [transcript, languageCode] = lines[Math.min(n++, 1)]; return { transcript, languageCode }; } });
  const c = call();
  await c.open;
  send(c.ws, { event: 'start', stream_sid: 'S1', start: { stream_sid: 'S1', from: '09814141414' } });
  try {
    await wait(100);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => said.some((x) => /kal baarish/.test(x)), 6000));
    await wait(400);
    await speak(c.ws, Buffer.concat([tone(800), quiet(1300)]));
    assert.ok(await until(() => said.some((x) => /^Sure, in English: .*(rain|Rain)/.test(x)), 8000), `said: ${said.join(' | ')}`);
  } finally {
    setStreamForTest({ stt: async () => ({ transcript: heardText }) });
    c.ws.close();
  }
});
