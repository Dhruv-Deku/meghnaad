import { heldout6 } from './heldout6.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout6()) { const g = classify(h.text); if (h.intent.includes(g.intent)) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '')).padEnd(22)} want ${h.intent.join('|').padEnd(14)} | ${h.text}`); }
console.log(`held-out 6: ${ok}/${heldout6().length} right (${(100 * ok / heldout6().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
