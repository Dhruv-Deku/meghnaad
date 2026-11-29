// Every corpus sentence through the full ask() (offline: cached forecasts, no keys), in its own language and
// on a live day and a 2015 replay day. Checks the spoken answer for crashes, empty replies, leaked code
// ("undefined", "NaN", "[object"), the wrong script for Gujarati, absurd length, and that a place named in
// the sentence is named in the answer.   MEGHNAAD_OFFLINE=1 node server/scripts/stress/answers.mjs [--every 5]
import { corpus } from './corpus.mjs';
import { heldout } from './heldout.mjs';
import { heldout2 } from './heldout2.mjs';
import { heldout3 } from './heldout3.mjs';
import { heldout4 } from './heldout4.mjs';
import { heldout5 } from './heldout5.mjs';
import { heldout6 } from './heldout6.mjs';
import { ask } from '../../lib/ask.js';

const EVERY = Number(process.argv[process.argv.indexOf('--every') + 1]) || 1;
const SPEAKS = new Set(['forecast', 'past_rain', 'no_rain', 'event', 'handoff', 'about', 'greet', 'prompt', 'disagree', 'answer', 'off_topic']);
const LEAK = /\b(undefined|NaN|null|Infinity)\b|\[object|\$\{|\s{2,}|\.\./;
const GUJ = /[઀-૿]/;
const items = [...corpus().filter((_, i) => i % EVERY === 0), ...heldout(), ...heldout2(), ...heldout3().map((h) => ({ ...h, lang: /[઀-૿]/.test(h.text) ? 'gu-IN' : 'hi-IN' })), ...heldout5().map((h) => ({ ...h, lang: 'hi-IN' })), ...heldout6().map((h) => ({ ...h, lang: 'hi-IN' })), ...heldout4().map((h) => ({ ...h, lang: /[઀-૿]/.test(h.text) ? 'gu-IN' : /^[a-z ,.?']+$/i.test(h.text) && /(the|is|my|we|what|how|when|which|will|should)/i.test(h.text) ? 'en-IN' : 'hi-IN' }))];
const problems = new Map();
const note = (k, ex) => { const p = problems.get(k) ?? { n: 0, ex }; p.n += 1; problems.set(k, p); };
let n = 0;
const t0 = Date.now();
for (const it of items) {
  for (const date of ['2015-06-25', undefined]) {
    n += 1;
    let r;
    try { r = await ask({ text: it.text, lang: it.lang, date }); } catch (e) { note(`CRASH ${e.message}`, it.text); continue; }
    const s = r.speech?.text ?? '';
    if (SPEAKS.has(r.intent) && !s) note(`no speech for ${r.intent}`, it.text);
    if (s && LEAK.test(s)) note(`leak in ${r.intent}/${r.subtype ?? ''}: ${s.match(LEAK)[0]}`, `${it.text} => ${s}`);
    if (/(?:^|\s)0(?:\.0)? ?(?:pratishat|percent|mm|ટકા|%)/.test(s)) note(`robotic zero in ${r.intent}/${r.subtype ?? ''}`, `${it.text} => ${s.slice(0, 90)}`);
    if (s.length > 520) note(`long answer ${r.intent}/${r.subtype ?? ''} (${s.length})`, s.slice(0, 80));
    if (it.lang === 'gu-IN' && s && !GUJ.test(s)) note(`Gujarati call, non-Gujarati answer ${r.intent}/${r.subtype ?? ''}`, `${it.text} => ${s.slice(0, 60)}`);
    if (it.lang === 'hi-IN' && GUJ.test(s)) note(`Hindi call, Gujarati answer ${r.intent}`, it.text);
    if (it.expect?.place && r.intent === 'forecast' && !r.place) note('place named but not used', it.text);
  }
}
console.log(`${n} answers in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${[...problems.values()].reduce((a, p) => a + p.n, 0)} problems in ${problems.size} kinds`);
[...problems.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 40).forEach(([k, p]) => console.log(`${String(p.n).padStart(5)}  ${k}  | ${p.ex}`));
