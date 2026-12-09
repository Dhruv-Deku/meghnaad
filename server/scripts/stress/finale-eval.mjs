// Accuracy and precision of every offline feature, on labelled sets written apart from the rules they test.
//   node --env-file-if-exists=../.env server/scripts/stress/finale-eval.mjs      (offline, no keys, no cost)
// Prints one table per feature and the failures, so a number on a slide can be traced to the sentences behind it.
process.env.MEGHNAAD_OFFLINE = '1';
const { classify } = await import('../../lib/ask.js');
const { parseReport } = await import('../../parser/index.js');
const { INTENSITY } = await import('../../parser/lexicon.js');
const { schemeIn, commodityIn, PRICE_WORDS } = await import('../../lib/sidedesk.js');
const { corpus } = await import('./corpus.mjs');
const held = await Promise.all(['heldout', 'heldout2', 'heldout3', 'heldout4', 'heldout5', 'heldout6']
  .map(async (f) => (await import(`./${f}.mjs`))[f]()));
const { stageCommand } = await import('../../../web/src/stage.js');
const { reads } = await import('../../../web/src/debate.js');

const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)}%` : '—');
const out = [];
const section = (name) => out.push(`\n## ${name}`);
const line = (s) => out.push(s);

// ---------- 1. Question routing: intent, per-intent precision / recall ----------
section('1. Question routing (classify)');
const rows = [
  ...corpus().map((c) => ({ text: c.text, want: [c.expect.intent], set: 'corpus' })),
  ...held.flat().map((h) => ({ text: h.text, want: [].concat(h.expect?.intent ?? h.intent), set: 'heldout' })),
];
const per = {};
const conf = new Map();
let ok = 0;
for (const r of rows) {
  const got = classify(r.text).intent;
  const hit = r.want.includes(got);
  if (hit) ok++;
  const truth = hit ? got : r.want[0];
  (per[truth] ??= { tp: 0, fn: 0, fp: 0 });
  (per[got] ??= { tp: 0, fn: 0, fp: 0 });
  if (hit) per[truth].tp++;
  else { per[truth].fn++; per[got].fp++; const k = `${truth} -> ${got}`; conf.set(k, [...(conf.get(k) ?? []), r.text]); }
}
const corpusN = rows.filter((r) => r.set === 'corpus').length;
line(`Sentences: ${rows.length} (${corpusN} generated corpus, ${rows.length - corpusN} hand-written held-out). Accuracy ${pct(ok, rows.length)}.`);
line('| Intent | n | Precision | Recall | F1 |');
line('| --- | --- | --- | --- | --- |');
for (const [k, v] of Object.entries(per).sort((a, b) => (b[1].tp + b[1].fn) - (a[1].tp + a[1].fn))) {
  const n = v.tp + v.fn;
  if (!n && !v.fp) continue;
  const p = v.tp / (v.tp + v.fp || 1), r = v.tp / (n || 1);
  line(`| ${k} | ${n} | ${(100 * p).toFixed(1)}% | ${(100 * r).toFixed(1)}% | ${(100 * (2 * p * r / (p + r || 1))).toFixed(1)}% |`);
}
const topConf = [...conf.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 8);
if (topConf.length) line(`Most common confusions: ${topConf.map(([k, v]) => `${k} ×${v.length} (e.g. "${v[0]}")`).join('; ')}`);

// ---------- 2. Rain parser: millimetres ----------
section('2. Rain parser: millimetres from what the farmer says');
const RATE = Object.fromEntries(INTENSITY.map((i) => [i.key, i.rate]));
const DUR = [['pandrah minute', 15], ['aadha ghanta', 30], ['ek ghanta', 60], ['dedh ghanta', 90], ['do ghante', 120], ['dhai ghante', 150],
  ['teen ghante', 180], ['poori raat', 360], ['2 ghante', 120], ['45 minute', 45]];
const DUR_EN = [['half an hour', 30], ['one hour', 60], ['two hours', 120], ['three hours', 180], ['all night', 360], ['20 minutes', 20]];
const INT_HI = [['halki', 'light'], ['tez', 'heavy'], ['moosladhaar', 'downpour']];
const INT_EN = [['light', 'light'], ['heavy', 'heavy'], ['very heavy', 'downpour']];
const cases = [];
for (const [d, m] of DUR) for (const [w, k] of INT_HI) {
  cases.push({ text: `${d} ${w} baarish hui`, lang: 'hi-IN', mm: (m / 60) * RATE[k], kind: 'duration x intensity (hi)' });
  cases.push({ text: `Aaj ${w} baarish ${d} tak chali.`, lang: 'hi-IN', mm: (m / 60) * RATE[k], kind: 'duration x intensity (hi)' });
}
for (const [d, m] of DUR_EN) for (const [w, k] of INT_EN) cases.push({ text: `It rained ${w} for ${d}.`, lang: 'en-IN', mm: (m / 60) * RATE[k], kind: 'duration x intensity (en)' });
for (const n of [5, 12, 25, 40, 63.5, 100]) {
  cases.push({ text: `${n} mm baarish hui`, lang: 'hi-IN', mm: n, kind: 'measured mm' });
  cases.push({ text: `We got ${n} mm of rain.`, lang: 'en-IN', mm: n, kind: 'measured mm' });
}
for (const [w, n] of [['ek', 1], ['do', 2], ['2', 2], ['teen', 3], ['dhai', 2.5], ['4', 4], ['paanch', 5]]) {
  cases.push({ text: `bottle mein ${w} nishaan`, lang: 'hi-IN', mm: n * 10, kind: 'bottle gauge' });
  cases.push({ text: `Paani ${w} nishaan tak aaya.`, lang: 'hi-IN', mm: n * 10, kind: 'bottle gauge' });
}
for (const [w, n] of [['two', 2], ['3', 3], ['four', 4]]) cases.push({ text: `${w} marks in the bottle`, lang: 'en-IN', mm: n * 10, kind: 'bottle gauge' });
cases.push({ text: 'बोतल में 3 निशान', lang: 'hi-IN', mm: 30, kind: 'bottle gauge' }, { text: 'બોટલ માં 2 નિશાન', lang: 'gu-IN', mm: 20, kind: 'bottle gauge' },
  { text: 'bottle mein 2 cm paani', lang: 'hi-IN', mm: 20, kind: 'bottle gauge' });
for (const [t, n] of [['2 inch varsad', 50.8], ['1 inch baarish', 25.4], ['aadha inch baarish', 12.7]]) cases.push({ text: t, lang: 'hi-IN', mm: n, kind: 'inches' });
const byKind = {};
const mmFails = [];
for (const c of cases) {
  const got = parseReport({ text: c.text, lang: c.lang }).report.rainMm;
  const b = (byKind[c.kind] ??= { n: 0, exact: 0, near: 0 });
  b.n++;
  const want = Math.round(c.mm * 10) / 10;
  if (got === want) b.exact++;
  if (got != null && Math.abs(got - want) <= Math.max(0.5, want * 0.1)) b.near++;
  else mmFails.push(`"${c.text}" -> ${got} (want ${want})`);
}
line('| Kind | n | Exact mm | Within 10% |');
line('| --- | --- | --- | --- |');
for (const [k, v] of Object.entries(byKind)) line(`| ${k} | ${v.n} | ${pct(v.exact, v.n)} | ${pct(v.near, v.n)} |`);
if (mmFails.length) line(`Misses: ${mmFails.slice(0, 12).join('; ')}`);

// ---------- 3. "No rain" and gauge detection: precision / recall ----------
section('3. Detectors: a dry-day report, and a bottle-gauge reading');
const NO_RAIN_POS = ['aaj baarish nahi hui', 'baarish nahi hui', 'koi baarish nahi', 'ek boond bhi nahi giri', 'aaj bilkul baarish nahi', 'no rain today',
  'it did not rain', 'no rain here', 'varsad nathi padyo', 'aaje varsad nathi', 'बारिश नहीं हुई', 'आज एक बूंद भी नहीं गिरी', 'વરસાદ નથી પડ્યો', 'આજે વરસાદ નથી',
  'Baarish nahi hui, mitti sookhi hai.', 'It didn\'t rain at all.', 'zara bhi baarish nahi', 'dry day today'];
const NO_RAIN_NEG = ['do ghante tez baarish hui', 'baarish ruki nahi', 'baarish ruki nahi, do ghante tez', 'do ghante tez baarish, paani nahi ruka',
  'halki baarish hui', 'it rained heavily', 'bottle mein 3 nishaan', 'mitti geeli hai', 'khet mein paani bhar gaya', '30 mm baarish',
  'kal baarish hogi?', 'barish band nahi hui saari raat', 'varsad bandh nathi thayo', 'it has not stopped raining'];
let tp = 0, fp = 0;
const nrFails = [];
for (const t of NO_RAIN_POS) { if (parseReport({ text: t }).report.noRain) tp++; else nrFails.push(`missed "${t}"`); }
for (const t of NO_RAIN_NEG) { if (parseReport({ text: t }).report.noRain) { fp++; nrFails.push(`false "${t}"`); } }
line(`No-rain: ${NO_RAIN_POS.length} dry-day sentences, ${NO_RAIN_NEG.length} that are not. Precision ${pct(tp, tp + fp)}, recall ${pct(tp, NO_RAIN_POS.length)}.`);
if (nrFails.length) line(`Errors: ${nrFails.join('; ')}`);
const G_POS = cases.filter((c) => c.kind === 'bottle gauge').map((c) => c.text);
const G_NEG = ['mitti 10 cm geeli hai', 'beej 3 cm gehra bona', '2 inch varsad', 'mitti ek bitta geeli', 'do ghante tez baarish', 'khet mein 1 foot paani',
  'paudha 5 cm ka ho gaya', '30 mm baarish'];
let gtp = 0, gfp = 0;
const gFails = [];
const isGauge = (t) => /nishaan|mark|cm \(/.test(parseReport({ text: t }).readBack ?? '') || /\b(nishaan|marks?)\b|^\d+(\.\d+)? cm$/.test(parseReport({ text: t }).report.amountSaid ?? '');
for (const t of G_POS) { if (isGauge(t)) gtp++; else gFails.push(`missed "${t}"`); }
for (const t of G_NEG) { if (isGauge(t)) { gfp++; gFails.push(`false "${t}"`); } }
line(`Gauge: ${G_POS.length} readings, ${G_NEG.length} look-alikes (soil cm, seed depth, inches). Precision ${pct(gtp, gtp + gfp)}, recall ${pct(gtp, G_POS.length)}.`);
if (gFails.length) line(`Errors: ${gFails.join('; ')}`);

// ---------- 4. Side desk: which scheme, which crop price ----------
section('4. Side desk: scheme and mandi routing');
const SCHEMES = [
  ['PM kisan ka paisa kab aayega', 'pmkisan'], ['pm kisan ki kisht nahi aayi', 'pmkisan'], ['kisan samman nidhi ka status', 'pmkisan'], ['पीएम किसान का पैसा', 'pmkisan'],
  ['PM-KISAN installment kab aayegi', 'pmkisan'], ['પીએમ કિસાન નો હપ્તો', 'pmkisan'],
  ['fasal bima kaise karein', 'pmfby'], ['bima ka claim kaise milega', 'pmfby'], ['crop insurance premium kitna hai', 'pmfby'], ['ole se nuksaan, muavza milega?', 'pmfby'],
  ['फसल बीमा कैसे करें', 'pmfby'], ['પાક વીમો કેવી રીતે', 'pmfby'],
  ['kisan credit card kaise banega', 'kcc'], ['kheti ke liye loan chahiye', 'kcc'], ['KCC card ka byaaj', 'kcc'], ['crop loan kahan milega', 'kcc'],
  ['soil health card kaise milega', 'soilcard'], ['mitti ki jaanch kahan hogi', 'soilcard'], ['soil test karwana hai', 'soilcard'], ['मिट्टी की जांच', 'soilcard'],
  ['kal baarish hogi?', null], ['moongfali kab boyen?', null], ['jeera mein kaunsi dawa', null], ['do ghante tez baarish hui', null], ['mandi mein gehun ka bhav', null],
];
let sOk = 0;
const sFails = [];
for (const [t, want] of SCHEMES) { const got = schemeIn(t)?.id ?? null; if (got === want) sOk++; else sFails.push(`"${t}" -> ${got} (want ${want})`); }
line(`Scheme routing: ${SCHEMES.length} questions (5 with no scheme). Accuracy ${pct(sOk, SCHEMES.length)}.`);
if (sFails.length) line(`Errors: ${sFails.join('; ')}`);
const CROPS = [['gehun ka bhav kya hai', 'Wheat'], ['sarson ka rate', 'Mustard'], ['kapas ka daam', 'Cotton'], ['moongfali ka bhav', 'Groundnut'], ['jeera ka bhav kya chal raha', 'Cumin Seed(Jeera)'],
  ['pyaz ka rate', 'Onion'], ['tamatar kitne ka bik raha', 'Tomato'], ['aloo ka bhav', 'Potato'], ['bajra ka daam', 'Bajra(Pearl Millet/Cumbu)'], ['chana ka bhav', 'Bengal Gram(Gram)(Whole)'],
  ['soyabean ka rate', 'Soyabean'], ['makka ka bhav', 'Maize'], ['dhaan ka rate', 'Paddy(Dhan)(Common)'], ['गेहूं का भाव', 'Wheat'], ['મગફળીનો ભાવ', 'Groundnut'], ['કપાસનો ભાવ', 'Cotton'],
  ['ઘઉંનો ભાવ', 'Wheat'], ['जीरा का भाव', 'Cumin Seed(Jeera)'], ['mandi bhav batao', null], ['what is the price today', null]];
let cOk = 0, pOk = 0;
const cFails = [];
for (const [t, want] of CROPS) {
  const got = commodityIn(t);
  if (got === want) cOk++; else cFails.push(`"${t}" -> ${got} (want ${want})`);
  if (PRICE_WORDS.test(t.toLowerCase())) pOk++; else cFails.push(`price words missed in "${t}"`);
}
line(`Mandi: ${CROPS.length} price questions. Crop named right ${pct(cOk, CROPS.length)}; recognised as a price question ${pct(pOk, CROPS.length)}.`);
if (cFails.length) line(`Errors: ${cFails.join('; ')}`);

// ---------- 5. Stage commands: what the presenter means, and what must not fire ----------
section('5. Stage mode: spoken commands (as Wispr Flow types them)');
const POS = [
  ['Go to the proof page.', 'route'], ['Open proof.', 'route'], ['Show me the proof page, please.', 'route'], ['Open how it decides.', 'route'], ['Open the evidence page.', 'route'],
  ['Open the live console.', 'route'], ['Go to the console.', 'route'], ['Go back home.', 'route'], ['Open the story page.', 'route'],
  ['Open the time machine.', 'tab'], ['Show the Time Machine, please.', 'tab'], ['Open thunder.', 'tab'], ['Open the data desk.', 'tab'],
  ['Close that.', 'close'], ['Back to the map.', 'close'], ['Close this panel.', 'close'],
  ['Hide the phone.', 'phone'], ['Show the phone.', 'phone'], ['Hide the Megh Sabha.', 'sabha'], ['Show the Sabha.', 'sabha'],
  ['Dark mode.', 'theme'], ['Light mode, please.', 'theme'], ['Watch the demo.', 'startDemo'], ['Stop the demo.', 'stopDemo'],
  ['Show the seed.', 'seed'], ['What does a false start cost?', 'seed'],
  ["Let's beat the Sabha.", 'voteOpen'], ['Start the vote.', 'voteOpen'], ['Open the vote.', 'voteOpen'],
  ['Reveal the answer.', 'voteReveal'], ['Show the result.', 'voteReveal'], ['What actually happened?', 'voteReveal'], ['Close the vote.', 'voteClose'],
  ['Where is it raining right now?', 'rainingNow'], ["Show today's rain.", 'rainingNow'], ['Where is it raining today?', 'rainingNow'],
  ['Pick number one.', 'pick'], ['Pick number two for wheat.', 'pick'], ['Take the first one.', 'pick'], ['Option three.', 'pick'],
  ['Show the real farmers.', 'realReports'], ['Hide the real reports.', 'realReports'],
  ['Bottle mein teen nishaan.', 'gauge'], ['Three marks in the bottle.', 'gauge'], ['बोतल में 2 निशान', 'gauge'],
  ['Let the Sabha argue.', 'debate'], ['Hear them argue.', 'debate'],
];
// Things a presenter says while the stage bar is listening: none of them is a command.
const NEG = [
  'Good morning, we are team Deku Developers.', 'Every year farmers in Gujarat lose their seed to false starts.', "MEGHNAAD turns a farmer's voice into a rain report.",
  'Here is the proof: thirty years of IMD gauge data.', 'Let me tell you the story of Ramesh from Chital.', 'The evidence comes from NASA and IMD.',
  'Our console shows every number with its source.', 'Thunder and lightning kill farmers every monsoon.', 'Seeds are the biggest cost before sowing.',
  'Farmers sow groundnut after the first big rain.', 'We used real data, not demo data.', 'The home of this idea is a village in Amreli.',
  'Two marks on the bottle mean twenty millimetres.', 'Light rain is not enough to sow.', 'Physics says wait and satellite says sow.',
  'It rained thirty millimetres yesterday in Amreli.', 'Thank you, any questions?', 'The phone is the only sensor a farmer needs.',
  'This data comes from 388 place-years.', 'The time it takes to answer is under one second.', 'Our team built this in forty-eight hours.',
  'We tested it with real farmers this week.', 'The map shows every village in India.', 'Close to half of sowing decisions go wrong after a false start.',
  'In 2015, twenty-seven dry days followed the first rain.', 'The Sabha is a council of five agents.', 'Judges, please scan the QR code.',
  'Wispr Flow lets me run this whole demo without touching the laptop.', 'A bottle costs twenty rupees.', 'One acre needs forty kilos of seed.',
  'Water is the most important input on a farm.', 'Show you how a farmer reports rain.', 'Story of every false start is the same.',
  'Open data from IMD makes this possible.', 'Close to five hundred teams are here today.', 'Pick any village in India and it works.',
  'The real farmers are the sensors.', 'Hide nothing: every source is linked.', 'Proof matters more than promises.',
  'Seed companies lose too when farmers re-sow.', 'Let me show the console.', 'Where is the rain going to fall next?',
  'Time machine replays are labelled as hindsight.', 'Thunder warnings come from lightning data.', 'Home, for Ramesh, is Chital.',
];
// Said with the filler and punctuation real speech has.
POS.push(['Okay MEGHNAAD, open the time machine.', 'tab'], ['Now show the seed, please.', 'seed'], ['Here is the proof. Open the proof page.', 'route'],
  ['So, pick number one for wheat.', 'pick'], ['Alright, reveal the answer.', 'voteReveal'], ['Okay, where is it raining right now?', 'rainingNow'],
  ['Water up to mark 2.', 'gauge'], ['Paani teen nishaan tak.', 'gauge'], ['Thunder.', 'tab'], ['Back to the map, please.', 'close']);
let cpOk = 0, fpN = 0;
const stFails = [];
for (const [t, want] of POS) { const g = stageCommand(t); if (g?.type === want) cpOk++; else stFails.push(`missed "${t}" -> ${g?.type ?? 'nothing'} (want ${want})`); }
for (const t of NEG) { const g = stageCommand(t); if (g) { fpN++; stFails.push(`FIRED on "${t}" -> ${g.type}`); } }
line(`${POS.length} commands, ${NEG.length} ordinary presenter sentences. Commands understood: ${pct(cpOk, POS.length)}. Ordinary sentences that fired a command: ${fpN} of ${NEG.length} (${pct(fpN, NEG.length)}).`);
if (stFails.length) line(`Errors: ${stFails.join('; ')}`);

// ---------- 6. The Sabha out loud: every verdict the agents can give has a reading ----------
section('6. Debate: verdict coverage');
const { readFileSync, readdirSync } = await import('node:fs');
const agentsDir = new URL('../../agents/', import.meta.url);
const codes = new Set();
for (const f of readdirSync(agentsDir).filter((x) => x.endsWith('.js') && !x.includes('test'))) {
  for (const m of readFileSync(new URL(f, agentsDir), 'utf8').matchAll(/verdict\s*[:=]\s*[^;\n]*/g)) for (const q of m[0].matchAll(/'([a-z_]+)'/g)) codes.add(q[1]);
}
const weather = [...codes].map((c) => [c, reads(c)]);
line(`Verdict codes in the agents: ${codes.size}. Read as rain: ${weather.filter((w) => w[1] === 'wet').map((w) => w[0]).join(', ')}. As dry: ${weather.filter((w) => w[1] === 'dry').map((w) => w[0]).join(', ')}. Not about rain: ${weather.filter((w) => !w[1]).map((w) => w[0]).join(', ')}.`);

console.log(out.join('\n'));
