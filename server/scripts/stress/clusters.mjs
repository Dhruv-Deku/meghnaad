// Failures grouped by cause (family, expected intent, what went wrong), with two example templates each.
import { corpus } from './corpus.mjs';
import { classify } from '../../lib/ask.js';
import { parseReport } from '../../parser/index.js';
const groups = new Map();
let n = 0, bad = 0;
for (const c of corpus()) {
  n += 1;
  const got = classify(c.text); const e = c.expect; const probs = [];
  if (got.intent !== e.intent) probs.push(`intent->${got.intent}${got.subtype ? '/' + got.subtype : ''}`);
  else for (const k of ['subtype', 'question', 'crop', 'when']) if (e[k] !== undefined && (got[k] ?? null) !== e[k]) probs.push(`${k}->${got[k]}`);
  if (c.parse) { const r = parseReport({ text: c.text, lang: c.lang }).report; for (const [k, v] of Object.entries(c.parse)) if (r[k] !== v) probs.push(`parse.${k}->${r[k]}`); }
  if (!probs.length) continue;
  bad += 1;
  const key = `${c.fam} ${e.intent}${e.subtype ? '/' + e.subtype : ''}${e.question !== undefined ? '/' + e.question : ''} :: ${probs.join(',')}`;
  const g = groups.get(key) ?? { n: 0, ex: new Set() }; g.n += 1; if (g.ex.size < 2) g.ex.add(c.text); groups.set(key, g);
}
console.log(`${bad}/${n} wrong (${(100 * bad / n).toFixed(1)}%), ${groups.size} causes`);
[...groups.entries()].sort((a, b) => b[1].n - a[1].n).forEach(([k, g]) => console.log(`${String(g.n).padStart(5)}  ${k}  | ${[...g.ex].join(' || ')}`));
