import { heldout4 } from './heldout4.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout4()) { const g = classify(h.text); if (h.intent.includes(g.intent)) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '')).padEnd(22)} want ${h.intent.join('|').padEnd(14)} | ${h.text}`); }
console.log(`held-out 4: ${ok}/${heldout4().length} right (${(100 * ok / heldout4().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
