// The crop pack: every crop's names find it, every answer is complete in all three languages, and the climate
// model agrees with India's official kharif/rabi sowing months.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEEDS, seedIn, climateFor, suitability } from './seeds.js';
import { seedAnswer } from './seedsay.js';
import { classify } from './ask.js';

const MAIN = new Set(['groundnut', 'jeera', 'wheat']);   // sowing these goes to the Megh Sabha

test('every name of every crop finds that crop, in Roman, Devanagari and Gujarati letters', () => {
  const wrong = [];
  for (const [key, c] of Object.entries(SEEDS)) {
    for (const name of c.roman.split('|').filter((x) => !/[\\(]/.test(x))) if (seedIn(name) !== key) wrong.push(`${name} -> ${seedIn(name)}`);
    for (const name of c.native) if (seedIn(name, name) !== key) wrong.push(`${name} -> ${seedIn(name, name)}`);
  }
  assert.deepEqual(wrong, []);
  assert.equal(seedIn('kali mirch ki kheti'), 'pepper');          // the longest name wins over "mirch"
  assert.equal(seedIn('મગફળી', 'મગફળી'), 'groundnut');            // not "મગ" (moong)
  assert.equal(seedIn('કપાસની વાવણી', 'કપાસની વાવણી'), 'cotton');   // a Gujarati ending on the name
});

test('"when do I sow X" and "how long does X take" reach the crop answer for every crop', () => {
  const wrong = [];
  for (const [key, c] of Object.entries(SEEDS)) {
    const roman = c.roman.split('|')[0];
    for (const q of [`${roman} kab boyen`, `${roman} kitne din mein tayyar hota hai`, ...(c.native[0] ? [`${c.native[0]} कब बोएं`] : [])]) {
      const r = classify(q);
      const want = MAIN.has(key) && /kab|कब/.test(q) ? 'decision' : 'crop_info';
      if (r.intent !== want || r.crop !== key) wrong.push(`${q} -> ${r.intent}/${r.crop}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('crop answers are complete for every crop, question, language and season', () => {
  const broken = [];
  for (const district of ['Amreli', 'Ludhiana', 'Thanjavur', 'Jaisalmer']) {
    for (const key of Object.keys(SEEDS)) for (const subtype of ['when', 'now', 'duration', 'temperature', 'water', 'soil', 'general']) {
      for (const lang of ['hi', 'en', 'gu']) for (const date of ['2026-11-29', '2026-06-15']) {
        const a = seedAnswer({ key, subtype, place: { district }, date, lang, n: 'Ramesh bhai' });
        if (!a?.text || /undefined|NaN|null|\$\{/.test(a.text) || !a.sources.length) broken.push(`${district} ${key} ${subtype} ${lang} ${date}`);
      }
    }
  }
  assert.deepEqual(broken.slice(0, 5), []);
  // A place with no district name still finds its climate by distance (Chital, Amreli).
  assert.equal(climateFor({ lat: 21.53, lon: 71.22 })?.district, 'Amreli');
});

test('the climate model rates the official sowing month suitable in at least 90% of farm districts', () => {
  const KHARIF = ['rice', 'maize', 'jowar', 'bajra', 'ragi', 'tur', 'soybean', 'groundnut', 'cotton'];
  const RABI = ['wheat', 'barley', 'oats', 'chana', 'alsi', 'mustard'];
  const D = ['Ludhiana', 'Karnal', 'Meerut', 'Varanasi', 'Patna', 'Indore', 'Jaipur', 'Amreli', 'Nashik', 'Guntur', 'Raichur', 'Thanjavur',
    'Cuttack', 'Akola', 'Bikaner', 'Hisar', 'Kota', 'Sangli', 'Belagavi', 'Nadia'];
  let ok = 0, all = 0;
  for (const key of [...KHARIF, ...RABI]) for (const d of D) {
    const clim = climateFor({ district: d });
    if (clim?.district !== d) continue;   // not in the IMD district list under this name
    const s = suitability(key, clim);
    const months = KHARIF.includes(key) ? [5, 6] : [9, 10];   // June-July; October-November
    all += 1;
    if (Math.max(...months.map((m) => s.irrigated[m])) >= 0.4) ok += 1;
  }
  assert.ok(ok / all >= 0.9, `${ok}/${all}`);
});

test('crop questions route: sowing another crop is answered; its care, doses and seed rate go to the helpline', () => {
  const sort = (q, ctx = null) => { const c = classify(q, ctx); return [c.intent, c.subtype ?? null, c.crop ?? null]; };
  assert.deepEqual(sort('bhindi kab boyen?'), ['crop_info', 'when', 'bhindi']);
  assert.deepEqual(sort('bhindi abhi bo sakta hoon?'), ['crop_info', 'now', 'bhindi']);
  assert.deepEqual(sort('tamatar kitne din mein tayyar hota hai'), ['crop_info', 'duration', 'tamatar']);
  assert.deepEqual(sort('kapas ke liye kaunsi mitti chahiye'), ['crop_info', 'soil', 'cotton']);
  assert.deepEqual(sort('moongfali kitne din mein tayyar hoti hai'), ['crop_info', 'duration', 'groundnut']);
  assert.equal(classify('moongfali kab boun?').intent, 'decision');
  assert.equal(classify('thand mein jeera ko kaise bachau pale se').intent, 'decision');
  assert.deepEqual(sort('bhindi ko paani doon?').slice(0, 2), ['handoff', 'crop']);
  assert.deepEqual(sort('bhindi ka beej kitna dalein').slice(0, 2), ['handoff', 'farm']);
  assert.deepEqual(sort('bhindi mein keede lag gaye').slice(0, 2), ['event', 'pest']);
  assert.equal(classify('do ghante baarish hui, bhindi ke khet mein paani bhara').intent, 'rain_report');
  assert.equal(classify('aaj kitni garmi hai?').intent, 'forecast');
  assert.deepEqual(sort('aur tamatar?', { intent: 'crop_info', subtype: 'when', crop: 'bhindi' }), ['crop_info', 'when', 'tamatar']);
  // Phrasings written after the rules, not used to tune them.
  assert.deepEqual(sort('bhai tamatar ki kheti karni hai, kab lagau?'), ['crop_info', 'when', 'tamatar']);
  assert.deepEqual(sort('mere khet mein kaali mitti hai, kapas lagaun kya'), ['crop_info', 'now', 'cotton']);
  assert.deepEqual(sort('pyaaz ki ropai ka sahi samay kya hai'), ['crop_info', 'when', 'pyaz']);
  assert.deepEqual(sort('सरसों की बुवाई का समय'), ['crop_info', 'when', 'mustard']);
  assert.deepEqual(sort('ganne ki fasal kitne mahine ki hoti hai'), ['crop_info', 'duration', 'sugarcane']);
  assert.deepEqual(sort('ઘઉંને કેટલું પાણી જોઈએ'), ['crop_info', 'water', 'wheat']);
  assert.deepEqual(sort('haldi ko kitni baarish chahiye'), ['crop_info', 'water', 'haldi']);
  assert.deepEqual(sort('ભીંડાની ખેતી વિશે માહિતી આપો'), ['crop_info', 'general', 'bhindi']);
  assert.deepEqual(sort('kal bhindi bo du kya, baarish to nahi hogi').slice(0, 2), ['forecast', 'rain']);
});

test('"which crop / vegetable / fruit?" lists what suits the month here, by season or temperature', async () => {
  const s = (q) => classify(q);
  assert.deepEqual([s('garmi mein kaunsi sabzi lagaye').subtype, s('garmi mein kaunsi sabzi lagaye').group, s('garmi mein kaunsi sabzi lagaye').month], ['suggest', 'veg', 2]);
  assert.deepEqual([s('which crop can i grow in december').group, s('which crop can i grow in december').month], ['field', 11]);
  assert.equal(s('kaunsa phal ka bagicha lagaun').group, 'fruit');
  assert.equal(s('શિયાળામાં કયું શાક વાવું').group, 'veg');
  const { seedSuggest } = await import('./seedsay.js');
  // Field crops only in their official season: November in Amreli is rabi (and MEGHNAAD's sourced cumin/wheat window).
  const nov = seedSuggest({ place: { district: 'Amreli' }, date: '2026-11-29', group: 'field', lang: 'en', n: 'Ramesh' }).text;
  assert.match(nov, /chickpea/);
  assert.doesNotMatch(nov, /cotton|groundnut|castor/);
  const jun = seedSuggest({ place: { district: 'Amreli' }, date: '2026-06-15', group: 'field', lang: 'en', n: 'Ramesh' }).text;
  assert.match(jun, /cotton/);
  assert.doesNotMatch(jun, /chickpea|wheat/);
  for (const lang of ['hi', 'en', 'gu']) for (const group of ['field', 'veg', 'fruit']) for (let month = 0; month < 12; month++) {
    const a = seedSuggest({ place: { district: 'Ludhiana' }, date: '2026-11-29', month, group, lang, n: 'X' });
    assert.ok(a?.text && !/undefined|NaN|null/.test(a.text), `${lang} ${group} ${month}`);
  }
});

test('the Data desk gets every crop\'s month-by-month fit for any district', async () => {
  const { cropCalendar } = await import('./seedsay.js');
  const c = cropCalendar({ district: 'Ludhiana' });
  assert.equal(c.district, 'Ludhiana');
  assert.equal(c.crops.length, Object.keys(SEEDS).length);
  assert.ok(c.crops.every((x) => x.irrigated.length === 12 && x.rainfed.length === 12 && x.irrigated.every((v) => v >= 0 && v <= 1)));
  assert.equal(c.crops.find((x) => x.key === 'wheat').season, 'rabi');
  const am = cropCalendar({ lat: 21.53, lon: 71.22 });
  assert.equal(am.district, 'Amreli');
  assert.deepEqual(am.crops.find((x) => x.key === 'wheat').localWindow.months, [10, 11]);   // 1 Nov - 10 Dec
  assert.equal(c.crops.find((x) => x.key === 'wheat').localWindow, undefined);              // Amreli only
});

test('the Megh Sabha keeps the Meta AI next steps only when every number is already in the Sabha', async () => {
  const { checkNext } = await import('../agents/phrase.js');
  const src = JSON.stringify({ lines: ['Satellite: about 127 mm', 'Physics: 67% of the last 30 monsoons'] });
  assert.equal(checkNext('Sow now while the soil holds the 127 mm of rain.', src), 'Sow now while the soil holds the 127 mm of rain.');
  assert.equal(checkNext('Wait 5 days before sowing.', src), null);              // 5 is not in the Sabha
  assert.equal(checkNext('Treat seed with mancozeb before sowing.', src), null);  // a chemical name
  assert.equal(checkNext('', src), null);
});
