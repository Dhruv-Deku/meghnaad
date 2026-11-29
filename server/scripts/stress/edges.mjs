// Edge cases: single words, typos, caps, mixed scripts, number ranges, emojis, long multi-part messages.
import { classify } from '../../lib/ask.js';
import { parseReport } from '../../parser/index.js';
const E = [
  ['baarish', ['forecast', 'rain_report', 'unknown', 'prompt']], ['mausam', ['forecast']], ['moongfali', ['decision', 'unknown']], ['help', ['about']], ['?', ['unknown', 'done']], ['2', ['unknown', 'done']],
  ['🌧️', ['unknown', 'done']], ['🙏', ['unknown', 'done', 'greet']], ['', ['done']], ['   ', ['done']],
  ['KAL BAARISH HOGI?', ['forecast']], ['Kal Baarish Hogi Kya', ['forecast']], ['kl barish hogi', ['forecast']], ['kal barrish hogi', ['forecast']], ['kal barsh hogi kya', ['forecast']],
  ['kal baris hogi', ['forecast']], ['mosam kesa he', ['forecast']], ['wether tomorrow', ['forecast']], ['will it rian tomorrow', ['forecast']], ['kal baa rish ho gi', ['forecast']],
  ['kal બારિશ hogi?', ['forecast']], ['moongfali बो दूं?', ['decision']], ['मूंगफली vavu?', ['decision']], ['khet में पानी भर गया', ['rain_report']],
  ['2-3 ghante tez baarish hui', ['rain_report']], ['do teen ghante baarish hui', ['rain_report']], ['2.5 inch baarish hui', ['rain_report']], ['dhai inch baarish', ['rain_report']], ['aadha inch varsad', ['rain_report']],
  ['pauna ghanta halki baarish', ['rain_report']], ['kal subah 6 baje se 9 baje tak baarish hui', ['rain_report']],
  ['namaste. kal raat do ghante tez baarish hui. khet mein paani bhar gaya. ab moongfali boun kya? aur kal baarish hogi kya?', ['rain_report', 'decision']],
  ['bhai sun, kal se tension mein hoon, pichhle saal fasal kharab hui thi, is baar bhi sookha lag raha hai, kya karun', ['decision', 'no_rain']],
  ['kal shaam ko baarish hogi ya nahi', ['forecast']], ['aaj dopahar mein dhoop rahegi', ['forecast']], ['abhi baarish ho rahi hai', ['rain_report']],
  ['abhi mausam kaisa hai', ['forecast']], ['kal subah thand padegi kya', ['forecast']],
];
let ok = 0;
for (const [t, want] of E) { const g = classify(t); const good = want.includes(g.intent); ok += good; if (!good) console.log(`BAD ${g.intent}/${g.subtype ?? g.question ?? ''} want ${want.join('|')} | ${JSON.stringify(t)}`); }
console.log(`edges: ${ok}/${E.length}`);
for (const t of ['2-3 ghante tez baarish hui', 'do teen ghante baarish hui', '2.5 inch baarish hui', 'dhai inch baarish', 'aadha inch varsad', 'pauna ghanta halki baarish', 'kal subah 6 baje se 9 baje tak baarish hui']) {
  const r = parseReport({ text: t }).report; console.log(`  parse ${JSON.stringify(t)} -> d=${r.durationMin} i=${r.intensity} mm=${r.rainMm}`);
}
