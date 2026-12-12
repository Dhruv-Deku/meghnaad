import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReport } from './index.js';
import { findVillageInText } from '../lib/villages.js';

test('golden path: half an hour heavy, then light', () => {
  const { report, readBack } = parseReport({ text: 'Aadha ghanta tez hui, phir halki.' });
  assert.equal(report.durationMin, 30);
  assert.equal(report.intensity, 'heavy');
  assert.equal(report.rainMm, 15);
  assert.match(readBack, /aadha ghanta tez baarish, phir halki/);
  assert.match(readBack, /Sahi hai\?$/);
});

test('soil a hand-span wet, water did not stand -> asks how long it rained', () => {
  const { report, clarify } = parseReport({ text: 'Paani nahi ruka, mitti ek bitta geeli hai' });
  assert.equal(report.soilClass, 'wet_20cm');
  assert.equal(report.soilDepthCm, 20);
  assert.equal(report.waterlogging, false);
  assert.equal(report.durationMin, null);
  assert.match(clarify, /kitni der/);
});

test('two hours of downpour with water standing in the field', () => {
  const { report } = parseReport({ text: 'do ghante moosladhaar, khet mein paani bhar gaya' });
  assert.equal(report.durationMin, 120);
  assert.equal(report.intensity, 'downpour');
  assert.equal(report.rainMm, 120);
  assert.equal(report.waterlogging, true);
});

test('one hour of light rain', () => {
  const { report } = parseReport({ text: 'ek ghanta halki baarish hui' });
  assert.deepEqual([report.durationMin, report.intensity, report.rainMm], [60, 'light', 5]);
});

test('minutes in digits', () => {
  const { report } = parseReport({ text: '20 minute tez barsa' });
  assert.deepEqual([report.durationMin, report.intensity, report.rainMm], [20, 'heavy', 10]);
});

test('Gujarati in Roman script: aadho kalak jordar varsad', () => {
  const { report } = parseReport({ text: 'aadho kalak jordar varsad, khetar ma paani bharayu', lang: 'gu-IN' });
  assert.deepEqual([report.durationMin, report.intensity, report.waterlogging], [30, 'heavy', true]);
});

test('English sentence with a hand-span', () => {
  const { report, readBack } = parseReport({ text: 'It rained heavily for half an hour, soil wet one span deep', lang: 'en-IN' });
  assert.deepEqual([report.durationMin, report.intensity, report.soilClass], [30, 'heavy', 'wet_20cm']);
  assert.match(readBack, /^I heard: half an hour heavy rain, soil wet one hand-span deep\. Is that right\?$/);
});

test('Hindi in Devanagari script', () => {
  const { report } = parseReport({ text: 'आधा घंटा तेज़ बारिश हुई, मिट्टी एक बित्ता गीली' });
  assert.deepEqual([report.durationMin, report.intensity, report.rainMm, report.soilClass], [30, 'heavy', 15, 'wet_20cm']);
});

test('three missed calls only -> downpour, provisional amount, low confidence', () => {
  const { report, clarify } = parseReport({ text: '', missedCalls: 3 });
  assert.equal(report.intensity, 'downpour');
  assert.equal(report.provisional, true);
  assert.ok(report.confidence < 0.3);
  assert.ok(clarify);
});

test('one and a half hours of drizzle, and the village is found in the sentence', () => {
  const text = 'Chital se bol raha hoon, dedh ghanta rimjhim hui';
  const { report } = parseReport({ text });
  assert.deepEqual([report.durationMin, report.intensity, report.rainMm], [90, 'light', 7.5]);
  const place = findVillageInText(text);
  assert.equal(place.village, 'Chital');
  assert.ok(Math.abs(place.lat - 21.74) < 0.01);
});

test('"khet bhar gaya" means standing water even without the word paani', () => {
  assert.equal(parseReport({ text: 'do ghante tez baarish, khet bhar gaya' }).report.waterlogging, true);
  assert.equal(parseReport({ text: 'ખેતર ભરાયું' }).report.waterlogging, true);
  assert.equal(parseReport({ text: 'khet nahi bhara' }).report.waterlogging, false);
});

test('rain "from night till morning" counts as an all-night rain, in all three scripts', () => {
  for (const text of ['kal raat se subah tak tez baarish', 'रात से सुबह तक तेज़ बारिश', 'રાત થી સવાર સુધી ધોધમાર વરસાદ']) {
    assert.equal(parseReport({ text }).report.durationMin, 360, text);
  }
});

test('the farmer\'s own measurement wins: mm and inches (inches next to soil words are soil depth)', () => {
  assert.equal(parseReport({ text: '50 mm baarish hui' }).report.rainMm, 50);
  assert.equal(parseReport({ text: 'do inch varsad padyo' }).report.rainMm, 50.8);
  assert.equal(parseReport({ text: '2 ઇંચ વરસાદ' }).report.rainMm, 50.8);
  const soil = parseReport({ text: 'mitti 2 inch geeli' }).report;
  assert.deepEqual([soil.rainMm, soil.soilClass], [null, 'damp_surface']);
});

test('time ranges, all day, "zyada" and "thodi"', () => {
  assert.equal(parseReport({ text: 'subah 5 baje se 7 baje tak tez baarish' }).report.durationMin, 120);
  assert.equal(parseReport({ text: 'poora din halki baarish' }).report.durationMin, 600);
  assert.equal(parseReport({ text: 'bahut zyada baarish hui' }).report.intensity, 'downpour');
  assert.equal(parseReport({ text: 'thodi si baarish' }).report.intensity, 'light');
});

test('a dry day is a 0 mm report in Hindi, Gujarati and English, any script', () => {
  for (const [text, lang] of [['aaj baarish nahi hui', 'hi-IN'], ['बारिश नहीं हुई', 'hi-IN'], ['આજે વરસાદ નથી પડ્યો', 'gu-IN'],
    ['ek boond bhi nahi giri', 'hi-IN'], ['no rain today', 'en-IN'], ['it did not rain', 'en-IN']]) {
    const { report, readBack, clarify } = parseReport({ text, lang });
    assert.equal(report.rainMm, 0, text);
    assert.equal(report.noRain, true, text);
    assert.equal(clarify, null, text);
    assert.match(readBack, /baarish nahi hui|no rain today/, text);
  }
  const soil = parseReport({ text: 'aaj baarish nahi hui, mitti sukhi hai' }).report;
  assert.equal(soil.soilClass, 'dry');
  assert.equal(parseReport({ text: 'baarish nahi hui' }).report.soilClass, null, 'no soil invented');
});

test('rain that did not stop, or water that did not stand, is not a dry day', () => {
  assert.equal(parseReport({ text: 'baarish ruki nahi, do ghante tez' }).report.rainMm, 60);
  assert.notEqual(parseReport({ text: 'baarish ruki nahi' }).report.noRain, true);
  assert.equal(parseReport({ text: 'do ghante tez baarish, paani nahi ruka' }).report.rainMm, 60);
});

test('the bottle gauge: marks are 10 mm, cm in a bottle is rain, cm in the soil is not', () => {
  const mm = (text, lang = 'hi-IN') => parseReport({ text, lang }).report.rainMm;
  assert.equal(mm('bottle mein 3 nishaan'), 30);
  assert.equal(mm('paani teen nishaan tak'), 30);
  assert.equal(mm('botal mein dhai nishaan'), 25);
  assert.equal(mm('बोतल में 3 निशान'), 30);
  assert.equal(mm('બોટલ માં 3 નિશાન', 'gu-IN'), 30);
  assert.equal(mm('water up to mark 2', 'en-IN'), 20);
  assert.equal(mm('bottle mein 2 cm paani'), 20);
  assert.equal(mm('mitti 10 cm geeli'), null, 'soil depth is not rain');
  const r = parseReport({ text: '3 marks in the bottle', lang: 'en-IN' });
  assert.equal(r.readBack, 'I heard: 3 marks (30 mm) of rain. Is that right?');
  assert.equal(parseReport({ text: 'bottle mein 3 nishaan' }).readBack, 'Maine suna: 3 nishaan (30 mm) baarish. Sahi hai?');
});

test('a denied intensity is not rain that fell: "no heavy rain, just drizzle"', () => {
  const { report, readBack } = parseReport({ text: 'no heavy rain, just a little drizzle for ten minutes', lang: 'en-IN' });
  assert.deepEqual(report.parts, [{ durationMin: 10, intensity: 'light' }]);
  assert.equal(report.intensity, 'light');
  assert.doesNotMatch(readBack, /heavy/);
  const hi = parseReport({ text: 'baarish tez nahi thi, halki thi, aadha ghanta', lang: 'hi-IN' }).report;
  assert.ok(hi.parts.every((p) => p.intensity === 'light'));
});

test('rain over several days asks for the total, not an hour count; "3 days ago" is one rain', () => {
  const hi = parseReport({ text: 'teen din se lagataar baarish ho rahi hai', lang: 'hi-IN' });
  assert.equal(hi.report.multiDay, 3);
  assert.equal(hi.report.rainMm, null);
  assert.match(hi.clarify, /kul kitni/);
  const en = parseReport({ text: 'it has been raining for three days', lang: 'en-IN' });
  assert.equal(en.report.multiDay, 3);
  assert.match(en.clarify, /how much rain in all/);
  const ago = parseReport({ text: 'teen din pehle do ghante baarish hui', lang: 'hi-IN' }).report;
  assert.equal(ago.multiDay, undefined);
  assert.equal(ago.durationMin, 120);
});
