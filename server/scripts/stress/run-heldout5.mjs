import { heldout5 } from './heldout5.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout5()) { const g = classify(h.text); if (h.intent.includes(g.intent)) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '')).padEnd(22)} want ${h.intent.join('|').padEnd(14)} | ${h.text}`); }
console.log(`held-out 5: ${ok}/${heldout5().length} right (${(100 * ok / heldout5().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
