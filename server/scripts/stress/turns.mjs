// Conversations, not single sentences: follow-ups that lean on the last answer, rain reports that go through
// /api/report's parser, and every Megh Sabha crop x question x day x language. Offline, no keys.
//   MEGHNAAD_OFFLINE=1 node server/scripts/stress/turns.mjs
import { ask, classify } from '../../lib/ask.js';
import { parseReport } from '../../parser/index.js';
import { runSabha } from '../../agents/index.js';
import { corpus } from './corpus.mjs';

const bad = [];
const check = (ok, what) => { if (!ok) bad.push(what); };

// 1. follow-ups: [first, follow-up, expected intent of the follow-up, expected field]
const CHAINS = [
  ['kal baarish hogi?', 'aur parso?', 'forecast', { when: 'dayAfter' }], ['kal baarish hogi?', 'parso?', 'forecast', { when: 'dayAfter' }],
  ['kal baarish hogi?', 'aur aaj?', 'forecast', { when: 'today' }], ['kal baarish hogi?', 'aur hafte bhar?', 'forecast', { when: 'week' }],
  ['kal baarish hogi?', 'aur hawa?', 'forecast', { subtype: 'wind' }], ['kal baarish hogi?', 'aur garmi?', 'forecast', { subtype: 'temp' }],
  ['kal baarish hogi?', 'aur Rajkot mein?', 'forecast', { place: 'Rajkot' }], ['Rajkot mein kal baarish hogi?', 'aur parso?', 'forecast', { place: 'Rajkot', when: 'dayAfter' }],
  ['will it rain tomorrow?', 'and the day after?', 'forecast', { when: 'dayAfter' }], ['will it rain tomorrow?', 'what about this week?', 'forecast', { when: 'week' }],
  ['કાલે વરસાદ આવશે?', 'અને પરમ દિવસે?', 'forecast', { when: 'dayAfter' }], ['कल बारिश होगी?', 'और परसों?', 'forecast', { when: 'dayAfter' }],
  ['kal kitni baarish hui?', 'aur pichhle hafte?', 'past_rain', { when: 'week' }], ['kal kitni baarish hui?', 'aur is saal?', 'past_rain', { when: 'season' }],
  ['gehun mein sinchai karun?', 'aur jeera?', 'decision', { crop: 'jeera', question: 'irrigate' }], ['moongfali boun?', 'aur gehun?', 'decision', { crop: 'wheat', question: 'sow' }],
  ['moongfali boun?', 'aur kal baarish hogi?', 'forecast', {}], ['kal baarish hogi?', 'moongfali boun?', 'decision', { question: 'sow' }],
  ['kal baarish hogi?', 'haan', 'prompt', {}], ['kal baarish hogi?', 'nahi bas', 'done', {}], ['kal baarish hogi?', 'galat hai', 'disagree', {}],
  ['kal baarish hogi?', 'theek hai dhanyavaad', 'done', {}], ['ole gire', 'aur keede bhi lage hain', 'event', { subtype: 'pest' }],
];
for (const [a, b, intent, fields] of CHAINS) {
  const first = await ask({ text: a, lang: /[઀-૿]/.test(a) ? 'gu-IN' : /^[a-z ?]+$/.test(a) && /will|what|and/.test(a + b) ? 'en-IN' : 'hi-IN' });
  const second = await ask({ text: b, context: first.context, lang: /[઀-૿]/.test(b) ? 'gu-IN' : 'hi-IN' });
  const got = classify(b, first.context);
  check(second.intent === intent, `follow-up "${a}" -> "${b}": ${second.intent} (want ${intent})`);
  for (const [k, v] of Object.entries(fields)) {
    const val = k === 'place' ? second.place : got[k];
    check(val === v, `follow-up "${a}" -> "${b}": ${k}=${val} (want ${v})`);
  }
}

// 2. every rain sentence through the parser: a read-back or a follow-up question, sane millimetres
let reports = 0;
for (const c of corpus().filter((x) => x.expect.intent === 'rain_report')) {
  reports += 1;
  const { report, readBack, clarify } = parseReport({ text: c.text, lang: c.lang });
  check(readBack || clarify, `no read-back or question: ${c.text}`);
  check(report.rainMm == null || (report.rainMm >= 0 && (report.rainMm <= 400 || report.flags.includes('implausible_total'))), `rain ${report.rainMm} mm unflagged: ${c.text}`);
  for (const s of [readBack, clarify]) check(!s || !/undefined|NaN|null|\[object/.test(s), `leak in "${s}"`);
}

// 3. the Megh Sabha: every crop x question x day x language answers, with spoken text
let sabhas = 0;
for (const crop of ['groundnut', 'jeera', 'wheat']) for (const question of ['sow', 'irrigate', 'spray', 'frost', 'harvest']) {
  for (const date of ['2015-06-25', '2025-05-22', '2024-07-10', undefined]) for (const lang of ['hi-IN', 'en-IN', 'gu-IN', 'ta-IN']) {
    sabhas += 1;
    try {
      const r = await runSabha({ farmerId: 'ramesh', crop, question, date, lang });
      check(r.referee?.advice, `no advice: ${crop} ${question} ${date} ${lang}`);
      check(r.speech?.text && !/undefined|NaN|\[object/.test(r.speech.text), `bad speech ${crop} ${question} ${date} ${lang}: ${r.speech?.text}`);
      check(r.agents?.length === 4 && r.agents.every((a) => a.line && !/undefined|NaN/.test(a.line)), `bad agent line ${crop} ${question} ${date}`);
    } catch (e) { bad.push(`CRASH sabha ${crop} ${question} ${date} ${lang}: ${e.message}`); }
  }
}
console.log(`${CHAINS.length} follow-ups, ${reports} rain reports, ${sabhas} Megh Sabhas: ${bad.length} problems`);
bad.slice(0, 60).forEach((b) => console.log('  ' + b));
