import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { greet, pressed, said, speakPrompt, answerCall, voiceMessage, resetLine, setLineForTest, forPhone, fetchRecording } from './exotel.js';
import { resetPhones, phoneStatus, lineCaller } from './phone.js';
import { realReports } from './reports.js';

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
  assert.match(body, /^Namaste, yeh Meghnaad hai\./);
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

test('a phone hears no "MEGHNAAD:", no long on-screen hints, and no more than about 25 seconds', () => {
  assert.equal(forPhone('MEGHNAAD: Kal baarish nahi. (Yeh Chital ka hai. Apni jagah ke liye "Find a village" se chuniye, ya naam boliye.)'), 'Kal baarish nahi.');
  assert.equal(forPhone('Tez baarish (lagbhag 25 mm) darj.'), 'Tez baarish (lagbhag 25 mm) darj.');
  assert.ok(forPhone('Ek lambi baat hai. '.repeat(60)).length <= 421);
});
