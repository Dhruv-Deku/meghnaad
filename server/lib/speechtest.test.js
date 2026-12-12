import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveRun, listRuns } from './speechtest.js';

test('a speech-test run is checked, scored per language and listed with its failures', () => {
  assert.ok(saveRun({ results: [] }).error);
  const out = saveRun({ condition: 'hall noise', device: 'test', results: [
    { lang: 'hi-IN', said: 'कल बारिश होगी क्या?', heard: 'कल बारिश होगी क्या', expect: 'forecast', got: 'forecast', ok: true, closeness: 1 },
    { lang: 'gu-IN', said: 'કાલે વરસાદ આવશે?', heard: 'કાલે', expect: 'forecast', got: 'unknown', ok: false, closeness: 0.3 },
  ] });
  assert.deepEqual([out.summary.n, out.summary.ok, out.summary.pct], [2, 1, 50]);
  assert.equal(out.summary.byLang['gu-IN'].ok, 0);
  const [run] = listRuns();
  assert.equal(run.condition, 'hall noise');
  assert.equal(run.failures.length, 1);
  assert.equal(run.failures[0].got, 'unknown');
});
