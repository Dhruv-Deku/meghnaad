import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { noticeIn, noteObservation, answerObservation, listObservations, setVillageAsker, resetObservations } from './observations.js';
import { ask } from './ask.js';

beforeEach(() => resetObservations());
const CHITAL = { village: 'Chital', lat: 21.73651, lon: 71.20119, district: 'Amreli', state: 'Gujarat' };

test('what a farmer mentions in passing is noticed; a question about coming weather is not', () => {
  assert.deepEqual(noticeIn('yahan abhi tez baarish ho rahi hai'), { kind: 'rain', when: 'now', rainMm: noticeIn('yahan abhi tez baarish ho rahi hai').rainMm });
  assert.equal(noticeIn('Main Bangalore mein hoon, yahan baarish ho rahi hai, kya spray karun?').kind, 'rain');
  assert.equal(noticeIn("It's raining really hard right now").kind, 'rain');
  assert.equal(noticeIn('kal baarish hogi?'), null);
  assert.deepEqual([noticeIn('kal raat ole gire').kind, noticeIn('kal raat ole gire').when], ['hail', 'yesterday']);
  assert.equal(noticeIn('khet mein paani bhar gaya').kind, 'flood');
  assert.equal(noticeIn('is baar baarish nahi hui, sookha pad raha hai').kind, 'no_rain');
  assert.equal(noticeIn('kapas mein keede lag gaye').kind, 'pest');
  assert.equal(noticeIn('meri bhains bimar hai'), null);
});

test('an unclear observation is put to the village; a neighbour\'s yes puts it on the rain map', async () => {
  const asked = [];
  setVillageAsker(async (o) => { asked.push(o.id); return 2; });
  const o = noteObservation({ farmerId: 'phone-test1', text: 'yahan abhi baarish ho rahi hai', place: CHITAL });
  assert.ok(o);
  assert.equal(noteObservation({ farmerId: 'phone-test1', text: 'baarish ho rahi hai abhi bhi', place: CHITAL }), null, 'not noted twice in two hours');
  // noting starts the checks in the background
  const t0 = Date.now();
  while (o.score == null && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
  assert.ok(o.score != null, 'checked');
  if (o.status === 'checking') assert.deepEqual(asked, [o.id], 'put to the village once');
  const after = answerObservation(o.id, true, 'phone-neighbour');
  assert.equal(after.status, 'confirmed');
  assert.ok(after.reportId, 'on the rain map');
  assert.ok(!JSON.stringify(listObservations()).includes('"num"'), 'no numbers in the list');
});

test('every app or call sentence is listened to in the background: rain mentioned with a sowing question is noted', async () => {
  setVillageAsker(async () => 0);
  await ask({ farmerId: 'obs-farmer', text: 'abhi yahan baarish ho rahi hai, kya gehun boun?', lang: 'hi-IN', place: CHITAL });
  const mine = listObservations().filter((x) => x.farmerId === 'obs-farmer');
  assert.equal(mine.length, 1);
  assert.equal(mine[0].kind, 'rain');
  assert.equal(mine[0].village, 'Chital');
});
