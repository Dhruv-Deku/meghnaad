import { heldout2 } from './heldout2.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout2()) {
  const g = classify(h.text); const want = [].concat(h.expect.intent);
  if (want.includes(g.intent)) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '') + (g.question ? '/' + g.question : '')).padEnd(26)} want ${want.join('|').padEnd(20)} | ${h.text}`);
}
console.log(`held-out 2: ${ok}/${heldout2().length} right (${(100 * ok / heldout2().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
