import { heldout } from './heldout.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout()) {
  const g = classify(h.text); const e = h.expect;
  const good = g.intent === e.intent && (e.question === undefined || g.question === e.question) && (e.subtype === undefined || g.subtype === e.subtype);
  if (good) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '') + (g.question ? '/' + g.question : '')).padEnd(26)} want ${(e.intent + (e.subtype ? '/' + e.subtype : '') + (e.question ? '/' + e.question : '')).padEnd(18)} | ${h.text}`);
}
console.log(`held-out: ${ok}/${heldout().length} right (${(100 * ok / heldout().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
