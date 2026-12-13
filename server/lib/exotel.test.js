import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { greet, pressed, said, speakPrompt, answerCall, voiceMessage, resetLine, setLineForTest, forPhone, fetchRecording, callFarmer, takeAlert } from './exotel.js';
import { resetPhones, phoneStatus, lineCaller } from './phone.js';
import { realReports } from './reports.js';
import { classify, placeTarget, barePlace } from './ask.js';

const FROM = '09876543210';
let n = 0;
const sid = () => `call-${n++}`;
const audio = { audio: Buffer.alloc(2000), mime: 'audio/mpeg' };
const saying = (text) => setLineForTest({ fetch: async () => audio, stt: async () => ({ transcript: text }) });

beforeEach(() => {
  resetLine(); resetPhones();
  for (const k of ['SARVAM_API_KEY', 'EXOTEL_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_CALLER_ID', 'EXOTEL_ANSWER_APP']) delete process.env[k];
  setLineForTest({ retry: 5, maxTries: 3 });
});

test('a new caller is put on the default village and hears the welcome and the keys (text, without Sarvam)', async () => {
  const body = await greet({ CallSid: sid(), CallFrom: FROM });
  assert.match(body, /^Namaste ji! Main Meghnaad hoon/);
  assert.match(body, /kuch bhi poochhiye/);
  assert.match(body, /ek, halki baarish\. Do, tez\. Teen, moosladhaar/);
  assert.equal(lineCaller(FROM).entry.place.village, 'Chital');
  assert.equal(phoneStatus().registered, 1);
});

test('key 2 files heavy rain on the caller\'s village and the line says so; no key takes the voice branch', async () => {
  const s = sid();
  await greet({ CallSid: s, CallFrom: FROM });
  assert.equal((await pressed({ CallSid: s, CallFrom: FROM, digits: '"2"' })).status, 200);
  const line = await said({ CallSid: s });
  assert.match(line, /Chital mein tez baarish darj/);
  assert.doesNotMatch(line, /SMS/);
  const mine = realReports({ days: 1 }).find((x) => x.channel === 'phone_call');
  assert.ok(mine);
  assert.match(mine.farmerId, /^phone-[0-9a-f]{10}$/);
  assert.equal((await pressed({ CallSid: sid(), CallFrom: FROM, digits: '""' })).status, 302);
  assert.equal((await pressed({ CallSid: sid(), CallFrom: FROM, digits: '"9"' })).status, 302);
});

test('a spoken report is heard, filed, and answered at the start of the next call', async () => {
  saying('do ghante tez baarish hui');
  const v = voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://s3-ap-southeast-1.amazonaws.com/exotelrecordings/x.mp3' });
  assert.equal(v.queued, true);
  const out = await v.done;
  assert.equal(out.ok, true);
  assert.equal(out.intent, 'rain_report');
  assert.match(out.answer, /Chital ki khabar darj/);
  assert.match(out.answer, /phir call/);
  const next = await greet({ CallSid: sid(), CallFrom: FROM });
  assert.match(next, /^Aapke pichhle sandesh ka jawab\. Chital ki khabar darj/);
  assert.doesNotMatch(await greet({ CallSid: sid(), CallFrom: FROM }), /pichhle sandesh/, 'an answer is given once');
});

test('a spoken question gets the chat\'s answer, without the app\'s on-screen hints', async () => {
  saying('kal baarish hogi?');
  const out = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(out.intent, 'forecast');
  const next = await greet({ CallSid: sid(), CallFrom: FROM });
  assert.match(next, /baarish/);
  assert.doesNotMatch(next, /Find a village/);
});

test('the recording is waited for while Exotel prepares it, and each call is heard once', async () => {
  let asked = 0;
  setLineForTest({ fetch: async () => (++asked < 3 ? null : audio), stt: async () => ({ transcript: 'halki baarish hui' }) });
  const s = sid();
  const v = voiceMessage({ CallSid: s, CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' });
  assert.equal(voiceMessage({ CallSid: s, CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).queued, false);
  const out = await v.done;
  assert.equal(asked, 3);
  assert.equal(out.intent, 'rain_report');
});

test('a recording link that is not Exotel\'s is never fetched', async () => {
  setLineForTest({ fetch: fetchRecording, stt: async () => ({ transcript: 'x' }) });
  const out = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://evil.example.com/a.mp3' }).done;
  assert.equal(out.ok, false);
  assert.match(out.why, /not on an Exotel host/);
  const http = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'http://x.amazonaws.com/a.mp3' }).done;
  assert.equal(http.ok, false);
});

test('"mera gaon Rajkot hai" moves the caller; "gaon mein baarish hui" is a report, not a village', async () => {
  saying('mera gaon Rajkot hai');
  const moved = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.match(moved.answer, /aapka gaon Rajkot/);
  assert.equal(lineCaller(FROM).entry.place.village, 'Rajkot');
  saying('gaon mein tez baarish hui');
  const rain = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(rain.intent, 'rain_report');
});

test('a cry for help is answered with the helplines', async () => {
  saying("I don't want to live anymore");
  const out = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(out.intent, 'safety');
  assert.match(out.answer, /14416/);
});

test('nothing heard: the caller is asked to call again', async () => {
  saying('');
  const out = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.match(out.answer, /samajh nahi aayi/);
});

test('the call back speaks the waiting answer to whichever leg is the farmer, once', async () => {
  saying('kal baarish hogi?');
  await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  const s = sid();
  const first = await answerCall({ CallSid: s, From: '08047000000', To: '+91 98765 43210' });
  assert.match(first, /baarish/);
  assert.equal(await answerCall({ CallSid: s, To: FROM }), first, 'HEAD then GET: the same answer');
  assert.match(await answerCall({ CallSid: sid(), To: FROM }), /koi naya jawab nahi/);
});

test('the speak prompt: live by default; for voice messages it says when the answer comes', async () => {
  assert.match(await speakPrompt(), /main sun raha hoon/);
  process.env.LINE_VOICE = 'message';
  assert.match(await speakPrompt(), /agli call par/);
  Object.assign(process.env, { EXOTEL_SID: 's', EXOTEL_API_KEY: 'k', EXOTEL_API_TOKEN: 't', EXOTEL_CALLER_ID: '0', EXOTEL_ANSWER_APP: '1' });
  assert.match(await speakPrompt(), /call karke jawab/);
  delete process.env.LINE_VOICE;
});

test('"jile ko Amreli se badalkar Jalandhar kar do" moves the caller; "meri baat suno" gets an instant yes', async () => {
  saying('Mere jile ko Amreli Chital se badalkar Punjab Jalandhar kar do');
  const moved = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(moved.intent, 'set_place');
  assert.match(moved.answer, /ab aapki jagah Jalandhar/);
  assert.equal(lineCaller(FROM).entry.place.village, 'Jalandhar');
  saying('meri baat suno');
  const ack = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.match(ack.answer, /main sun raha hoon/);
});

test('"mere jile ko Punjab Jalandhar kar do" moves the caller without "badal"/"change"; "jagah saaf kar do" does not', async () => {
  saying('Mere jile ko Punjab Ludhiana kar do.');
  const moved = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(moved.intent, 'set_place');
  assert.equal(lineCaller(FROM).entry.place.village, 'Ludhiana');
  for (const s of ['gaon Rajkot rakh do', 'मेरे जिले को पंजाब जालंधर कर दो']) assert.equal(classify(s).intent, 'set_place', s);
  for (const s of ['jagah saaf kar do', 'gaon mein baarish band kar do', 'khet ki sinchai kar do']) assert.notEqual(classify(s).intent, 'set_place', s);
  // "Chital" misheard as "Chikhli": the named district wins over a Chikhli in Maharashtra; "rakh" is not a place.
  assert.equal((await placeTarget('Mera jila Amreli Chikhli kar do')).village, 'Amreli');
  assert.equal((await placeTarget('gaon Rajkot rakh do')).village, 'Rajkot');
  assert.equal((await placeTarget('mera gaon Navi Mumbai kar do')).village, 'Navi Mumbai');
});

test('a phone hears no "MEGHNAAD:", no long on-screen hints, and no more than about 25 seconds', () => {
  assert.equal(forPhone('MEGHNAAD: Kal baarish nahi. (Yeh Chital ka hai. Apni jagah ke liye "Find a village" se chuniye, ya naam boliye.)'), 'Kal baarish nahi.');
  assert.equal(forPhone('Tez baarish (lagbhag 25 mm) darj.'), 'Tez baarish (lagbhag 25 mm) darj.');
  assert.ok(forPhone('Ek lambi baat hai. '.repeat(60)).length <= 421);
});

test('MEGHNAAD calls a farmer: Exotel is asked to dial them into the live flow, and the alert waits for them once', async () => {
  assert.equal((await callFarmer('12345')).status, 400);
  assert.equal((await callFarmer('9876543210')).status, 501, 'no Exotel keys: nothing is dialled');
  Object.assign(process.env, { EXOTEL_SID: 'acct', EXOTEL_API_KEY: 'k', EXOTEL_API_TOKEN: 't', EXOTEL_CALLER_ID: '08000000000', EXOTEL_CALL_APP: '42' });
  const realFetch = globalThis.fetch;
  let asked = null;
  globalThis.fetch = async (url, init) => { asked = { url: String(url), body: String(init.body), auth: init.headers.authorization }; return { ok: true, status: 200, json: async () => ({ Call: { Sid: 'x' } }) }; };
  try {
    const out = await callFarmer('+91 98765 43210');
    assert.equal(out.ok, true);
    assert.match(out.said, /^Namaste, Meghnaad bol raha hoon/);
    assert.match(asked.url, /\/v1\/Accounts\/acct\/Calls\/connect\.json$/);
    assert.match(asked.body, /From=09876543210/);
    assert.match(asked.body, /start_voice%2F42/);
    assert.match(asked.auth, /^Basic /);
    assert.equal(takeAlert('08000000000', '09876543210')?.num, '9876543210', 'the farmer is whichever leg has the alert');
    assert.equal(takeAlert('09876543210'), null, 'used once');
  } finally {
    globalThis.fetch = realFetch;
    for (const k of ['EXOTEL_SID', 'EXOTEL_API_KEY', 'EXOTEL_API_TOKEN', 'EXOTEL_CALLER_ID', 'EXOTEL_CALL_APP']) delete process.env[k];
  }
});

test('only a place, "Sasaram Rohtas Bihar", moves the caller there; everyday words are never a village', async () => {
  saying('Sasaram Rohtas Bihar.');
  const moved = await voiceMessage({ CallSid: sid(), CallFrom: FROM, RecordingUrl: 'https://x.amazonaws.com/a.mp3' }).done;
  assert.equal(moved.intent, 'set_place');
  assert.match(lineCaller(FROM).entry.place.village, /^Sasar[aā]m$/);
  assert.match((await barePlace('main Sasaram mein rehta hoon')).village, /^Sasar[aā]m$/);
  assert.equal((await barePlace('Rajkot, Gujarat')).village, 'Rajkot');
  // The words around a place, and doubled vowels from speech-to-text, still find it fast, without the AI.
  for (const [said, village] of [['ab hum log Sasaram ke paas shift ho gaye hain', /^Sasar[aā]m$/], ['I moved to Nagpur', /^Nagpur$/],
    ['Location update kar do, ab main Kota Rajasthan mein hoon', /^Kota$/], ['Saasaaraam Bihaar', /^Sasar[aā]m$/], ['main Patna shift ho gaya', /^Patna$/], ['Gaya', /^Gaya$/]]) {
    assert.match((await barePlace(said))?.village ?? '', village, said);
  }
  assert.equal((await barePlace('सासाराम रोहतास बिहार')).state, 'Bihar');
  // Not places: everyday words, and sentences or names that only contain one (Gaya, a hamlet called Ganga or English).
  for (const s of ['khet', 'haan ji', 'kal', 'Ramesh bhai', 'abhi nahi', 'Tubewell sukh gaya', 'English mein baat karo', 'Ganga', 'Sita Ram', 'ट्यूबवेल सूख गया']) assert.equal(await barePlace(s), null, s);
  assert.equal((await placeTarget('मेरे जिले को पंजाब जालंधर कर दो')).village, 'Jalandhar');
});
