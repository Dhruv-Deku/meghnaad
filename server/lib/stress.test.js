// Every 20th corpus sentence and all three hand-written held-out sets must keep sorting right, so a change to
// one rule can't quietly break another. The full runs live in scripts/stress (55,000 sentences, 110,000 answers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from './ask.js';
import { corpus } from '../scripts/stress/corpus.mjs';
import { heldout } from '../scripts/stress/heldout.mjs';
import { heldout2 } from '../scripts/stress/heldout2.mjs';
import { heldout3 } from '../scripts/stress/heldout3.mjs';
import { heldout4 } from '../scripts/stress/heldout4.mjs';
import { heldout5 } from '../scripts/stress/heldout5.mjs';
import { heldout6 } from '../scripts/stress/heldout6.mjs';

test('a sample of the 55,000-sentence corpus sorts as expected', () => {
  const wrong = corpus().filter((_, i) => i % 20 === 0).filter((c) => {
    const g = classify(c.text);
    return g.intent !== c.expect.intent || (c.expect.question !== undefined && (g.question ?? null) !== c.expect.question)
      || (c.expect.subtype !== undefined && g.subtype !== c.expect.subtype);
  }).map((c) => c.text);
  assert.deepEqual(wrong.slice(0, 10), []);
});

test('the held-out sets sort as expected', () => {
  const wrong = [...heldout(), ...heldout2(), ...heldout3(), ...heldout4(), ...heldout5(), ...heldout6()].filter((h) => {
    const g = classify(h.text);
    const want = [].concat(h.expect?.intent ?? h.intent);
    return !want.includes(g.intent) || (h.expect?.question !== undefined && g.question !== h.expect.question);
  }).map((h) => h.text);
  assert.deepEqual(wrong, []);
});
