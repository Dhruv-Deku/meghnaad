import { heldout3 } from './heldout3.mjs';
import { classify } from '../../lib/ask.js';
let ok = 0; const bad = [];
for (const h of heldout3()) { const g = classify(h.text); if (h.intent.includes(g.intent)) ok += 1; else bad.push(`${(g.intent + (g.subtype ? '/' + g.subtype : '')).padEnd(22)} want ${h.intent.join('|').padEnd(16)} | ${h.text}`); }
console.log(`held-out 3: ${ok}/${heldout3().length} right (${(100 * ok / heldout3().length).toFixed(1)}%)`);
bad.forEach((b) => console.log('  ' + b));
