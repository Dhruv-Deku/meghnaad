// Runs the corpus through MEGHNAAD's sorting rules and rain parser (offline, no keys, no cost) and reports
// what came out wrong, grouped by template.   node server/scripts/stress/run.mjs [--show 40] [--fam hi]
import { corpus } from './corpus.mjs';
import { classify } from '../../lib/ask.js';
import { parseReport } from '../../parser/index.js';

const args = process.argv.slice(2);
const SHOW = Number(args[args.indexOf('--show') + 1]) || 30;
const FAM = args.includes('--fam') ? args[args.indexOf('--fam') + 1] : null;

const all = corpus().filter((c) => !FAM || c.fam === FAM);
const fails = new Map();
let ok = 0;
const byIntent = {};
for (const c of all) {
  const got = classify(c.text);
  const e = c.expect;
  const problems = [];
  if (got.intent !== e.intent) problems.push(`intent ${got.intent}${got.subtype ? '/' + got.subtype : ''} (want ${e.intent})`);
  else {
    if (e.subtype !== undefined && got.subtype !== e.subtype) problems.push(`subtype ${got.subtype} (want ${e.subtype})`);
    if (e.question !== undefined && (got.question ?? null) !== e.question) problems.push(`question ${got.question} (want ${e.question})`);
    if (e.crop !== undefined && got.crop !== e.crop) problems.push(`crop ${got.crop} (want ${e.crop})`);
    if (e.when !== undefined && got.when !== e.when) problems.push(`when ${got.when} (want ${e.when})`);
  }
  if (c.parse) {
    const r = parseReport({ text: c.text, lang: c.lang }).report;
    for (const [k, v] of Object.entries(c.parse)) if (r[k] !== v) problems.push(`parse.${k} ${r[k]} (want ${v})`);
  }
  const b = (byIntent[e.intent] ??= { n: 0, ok: 0 });
  b.n += 1;
  if (!problems.length) { ok += 1; b.ok += 1; continue; }
  const key = `[${c.fam}] ${c.template} :: ${problems.join('; ')}`;
  const f = fails.get(key) ?? { n: 0, example: c.text };
  f.n += 1;
  fails.set(key, f);
}
console.log(`${all.length} sentences, ${ok} right (${(100 * ok / all.length).toFixed(1)}%), ${fails.size} failing templates`);
for (const [k, v] of Object.entries(byIntent).sort()) console.log(`  ${k.padEnd(12)} ${v.ok}/${v.n} (${(100 * v.ok / v.n).toFixed(1)}%)`);
console.log('--- failures (most frequent first) ---');
[...fails.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, SHOW).forEach(([k, v]) => console.log(`${String(v.n).padStart(4)}  ${k}   e.g. "${v.example}"`));
