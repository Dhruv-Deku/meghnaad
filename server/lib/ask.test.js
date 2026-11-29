import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, numbersGrounded, ask, KCC, PMFBY } from './ask.js';

const intentOf = (text) => { const c = classify(text); return [c.intent, c.subtype ?? c.question ?? null]; };

test('rain that fell is a rain report, in all three scripts', () => {
  for (const s of ['Do ghante moosladhaar hui, khet bhar gaya', 'kal raat se subah tak tez baarish', 'दो घंटे तेज़ बारिश हुई', 'બે કલાક ધોધમાર વરસાદ']) {
    assert.equal(classify(s).intent, 'rain_report', s);
  }
});

test('questions about coming weather are forecasts, not reports', () => {
  assert.deepEqual(intentOf('kal baarish hogi kya?'), ['forecast', 'rain']);
  assert.deepEqual(intentOf('कल बारिश होगी क्या?'), ['forecast', 'rain']);
  assert.deepEqual(intentOf('કાલે વરસાદ આવશે?'), ['forecast', 'rain']);
  assert.deepEqual(intentOf('kal hawa tez rahegi?'), ['forecast', 'wind']);
  assert.deepEqual(intentOf('monsoon kab aayega?'), ['forecast', 'onset']);
  assert.equal(classify('agle hafte baarish aayegi?').when, 'week');
});

test('sow / irrigate / spray questions go to the Megh Sabha with the crop', () => {
  assert.deepEqual(classify('kal jeera boun?'), { intent: 'decision', crop: 'jeera', question: 'sow', sure: true });
  assert.deepEqual(intentOf('gehun mein sinchai karun?'), ['decision', 'irrigate']);
  assert.equal(classify('મગફળી વાવું?').crop, 'groundnut');
  assert.equal(classify('spray karun aaj?').crop, null);          // the scenario's crop is used
});

test('damage and pests are logged events; doses, money and other crops go to the helplines', () => {
  assert.deepEqual(intentOf('ole gire, fasal gir gayi'), ['event', 'hail']);
  assert.deepEqual(intentOf('ખેતરમાં કરા પડ્યા'), ['event', 'hail']);
  assert.deepEqual(intentOf('kapas mein keeda lag gaya'), ['event', 'pest']);
  assert.deepEqual(intentOf('bijli giri gaon mein'), ['event', 'lightning']);
  assert.deepEqual(intentOf('kaunsi dawa daalun?'), ['handoff', 'chemical']);
  assert.deepEqual(intentOf('khaad kab daalun?'), ['handoff', 'fertiliser']);
  assert.deepEqual(intentOf('mandi mein bhav kya hai?'), ['handoff', 'money']);
  assert.deepEqual(intentOf('kapas bo du?'), ['crop_info', 'now']);
  assert.equal(classify('kapas mein paani doon?').otherCrop, 'kapas');
  assert.equal(classify('nahi bas').intent, 'done');
});

test('an LLM answer may only use numbers from the facts or the question', () => {
  const facts = { forecastNext7Days: [{ rainMm: 12.5, chancePct: 70 }] };
  assert.equal(numbersGrounded('Kal 12.5 mm baarish, 70 pratishat', facts), true);
  assert.equal(numbersGrounded('Kal 20 mm baarish', facts), false);
  assert.equal(numbersGrounded('2 din ruko', facts, 'kya 2 din ruku?'), true);
});

test('spoken answers name the right helpline and never a chemical', async () => {
  const hail = await ask({ text: 'ole gire', date: '2015-06-25' });
  assert.match(hail.speech.text, new RegExp(PMFBY));
  assert.match(hail.speech.text, /72/);
  const pest = await ask({ text: 'kapas mein keeda lag gaya', date: '2015-06-25' });
  assert.match(pest.speech.text, new RegExp(KCC));
  const old = await ask({ text: 'kal baarish hogi kya?', date: '2015-06-25' });
  assert.match(old.speech.text, /forecast hamare paas nahi/);   // no archive before 2024: say so
  const report = await ask({ text: 'do ghante tez baarish hui', date: '2015-06-25' });
  assert.deepEqual([report.intent, report.speech], ['rain_report', null]);
});

test('questions about MEGHNAAD itself get an answer, not a helpline', async () => {
  for (const s of ['Megh Sabha kya hai?', 'मैं पूछ रहा हूं कि मेघ सभा क्या है', 'tum kaun ho?', 'મેઘનાદ શું છે?', 'what can you do?']) {
    assert.equal(classify(s).intent, 'about', s);
  }
  const r = await ask({ text: 'Megh Sabha kya hai?', date: '2015-06-25' });
  assert.match(r.speech.text, /chaar salahkaar/);
  assert.doesNotMatch(r.speech.text, new RegExp(KCC));
});

test('short replies, greetings, "no rain", past rain and two-in-one sentences', () => {
  assert.equal(classify('haan').intent, 'prompt');
  assert.equal(classify('namaste').intent, 'greet');
  assert.equal(classify('theek hai').intent, 'done');
  assert.deepEqual(intentOf('jiru vavu ke nahi?'), ['decision', 'sow']);     // "nahi" is not goodbye here
  assert.equal(classify('baarish nahi hui').intent, 'no_rain');
  assert.equal(classify('sookha pad raha hai').intent, 'no_rain');
  assert.deepEqual([classify('kal kitni baarish hui?').intent, classify('kal kitni baarish hui?').when], ['past_rain', 'yesterday']);
  assert.equal(classify('is saal kitni baarish hui?').when, 'season');
  const both = classify('baarish hui do ghante, ab moongfali boun kya?');
  assert.deepEqual([both.intent, both.crop, both.question], ['rain_report', 'groundnut', 'sow']);
  assert.equal(classify('baarish ke saath ole bhi gire').alsoRain, true);
  assert.deepEqual([classify('ab kya karun?').intent, classify('ab kya karun?').question], ['decision', null]);
  assert.equal(classify('Pune mein baarish kab aayegi?').when, 'week');
  assert.equal(classify('आज मौसम कैसा रहेगा').intent, 'forecast');
});

test('a bare follow-up continues the last answer', () => {
  const ctx = { intent: 'forecast', subtype: 'rain', when: 'tomorrow' };
  assert.deepEqual([classify('aur parso?', ctx).intent, classify('aur parso?', ctx).when], ['forecast', 'dayAfter']);
  assert.equal(classify('aur hafte bhar?', ctx).when, 'week');
  assert.deepEqual([classify('aur jeera?', { intent: 'decision', question: 'irrigate' }).crop, classify('aur jeera?', { intent: 'decision', question: 'irrigate' }).question], ['jeera', 'irrigate']);
  assert.equal(classify('aur parso?').intent, 'unknown');                  // no context: not a follow-up
});

test('replay days answer past rain from IMD gauges, and Gujarati gets Gujarati', async () => {
  const r = await ask({ text: 'kal kitni baarish hui?', date: '2015-06-25' });
  assert.match(r.speech.text, /IMD rain gauge/);
  const g = await ask({ text: 'ole gire', lang: 'gu-IN', date: '2015-06-25' });
  assert.match(g.speech.text, /કરા/);
});

test('a language the rules do not read gets an English answer when Sarvam is not set', async () => {
  const saved = process.env.SARVAM_API_KEY;
  delete process.env.SARVAM_API_KEY;
  const r = await ask({ text: 'will it rain tomorrow?', lang: 'ta-IN', date: '2015-06-25' });
  assert.equal(r.intent, 'forecast');
  assert.match(r.speech.text, /no forecast saved/);                    // English, not Hinglish
  if (saved) process.env.SARVAM_API_KEY = saved;
});

test('"mausam kaisa hai?" is today\'s general weather; "yeh galat hai" is a correction, not a rain report', async () => {
  for (const s of ['मौसम कैसा है', 'mausam kaisa hai?', 'મોસમ કેવું છે?']) {
    const c = classify(s);
    assert.deepEqual([c.intent, c.subtype, c.when], ['forecast', 'general', 'today'], s);
  }
  assert.equal(classify('kal mausam kaisa rahega?').when, 'tomorrow');
  assert.equal(classify('इस 0% 0 मिलीमीटर तो गलत हो गया').intent, 'disagree');
  assert.equal(classify('galat hai, yahan to do ghante tez baarish hui').intent, 'rain_report');   // their report wins
  const r = await ask({ text: 'yeh galat hai', date: '2015-06-25' });
  assert.match(r.speech.text, /galat bhi ho sakta hai/);
  assert.doesNotMatch(r.speech.text, /0 pratishat/);
});

test('the farmer\'s chosen location is used, and junk locations are ignored', async () => {
  const { cleanPlace } = await import('./ask.js');
  assert.equal(cleanPlace({ village: 'Pune', lat: 18.52, lon: 73.86 }).village, 'Pune');
  assert.equal(cleanPlace({ lat: 51.5, lon: -0.1 }), null);            // not in India
  assert.equal(cleanPlace({ lat: 'x', lon: 73 }), null);
  const r = await ask({ text: 'kal baarish hogi?', date: '2015-06-25', place: { village: 'Pune', lat: 18.52, lon: 73.86 } });
  assert.equal(r.intent, 'forecast');
  const { nearestPlace } = await import('./villages-india.js');
  const near = nearestPlace(21.74, 71.23);
  assert.ok(near && near.km < 5, JSON.stringify(near));
});

test('season totals, Hindi in Gujarati letters, best guesses, and who is addressed', async () => {
  const s = classify('is saal 25 inch baarish hui');
  assert.deepEqual([s.intent, s.mm], ['season_report', 635]);                // not a one-day report
  assert.equal(classify('kal બારિશ hogi?').intent, 'forecast');
  assert.equal(classify('હવામાન કેવું છે').subtype, 'general');               // still Gujarati first
  const { salvage } = await import('./ask.js');
  assert.equal(salvage('moongfali ke baare mein batao').intent, 'decision');
  assert.equal(salvage('aasman mein kaale baadal').intent, 'forecast');
  const live = await ask({ text: 'namaste', place: { village: 'Pune', lat: 18.52, lon: 73.86 } });
  assert.match(live.speech.text, /Kisan bhai/);
  const replay = await ask({ text: 'namaste', date: '2015-06-25', place: { village: 'Pune', lat: 18.52, lon: 73.86 } });
  assert.match(replay.speech.text, /Ramesh bhai/);                          // replays stay on the demo farmer
});

test('small talk: "kem cho?" is answered like a person, and "majama" after a greeting gets its own reply', async () => {
  assert.deepEqual(intentOf('કેમ છો'), ['greet', 'how']);
  assert.deepEqual(intentOf('kaise ho bhai'), ['greet', 'how']);
  assert.deepEqual(intentOf('કેમ છો બોલે તો મજામાં બોલે ના'), ['greet', 'how']);
  assert.deepEqual([classify('મજામાં', { intent: 'greet' }).intent, classify('મજામાં', { intent: 'greet' }).subtype], ['greet', 'fine']);
  const how = await ask({ text: 'કેમ છો', lang: 'gu-IN', date: '2015-06-25' });
  assert.match(how.speech.text, /મજામાં/);
  const again = await ask({ text: 'namaste', lang: 'hi-IN', date: '2015-06-25', context: { intent: 'greet' } });
  assert.match(again.speech.text, /main yahin hoon/);
  assert.equal(classify('mausam kaisa hai?').intent, 'forecast');
});
