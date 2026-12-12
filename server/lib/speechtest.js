// Runs of the real-speech test (web #/speechtest): sentences read aloud on a phone, scored by whether the spoken
// version is sorted the same way as the printed one. Kept in state/speechtest.jsonl (the Docker volume).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { SERVER_DIR } from './data.js';

const STORE = process.env.SPEECHTEST_FILE ?? join(SERVER_DIR, 'state', 'speechtest.jsonl');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';
const runs = [];
if (persist && existsSync(STORE)) {
  for (const line of readFileSync(STORE, 'utf8').split('\n')) { try { if (line.trim()) runs.push(JSON.parse(line)); } catch { /* torn line */ } }
}

const str = (s, n) => String(s ?? '').slice(0, n);
const pct = (ok, n) => (n ? Math.round((1000 * ok) / n) / 10 : null);
function summary(results) {
  const of = (list) => ({ n: list.length, ok: list.filter((r) => r.ok).length, pct: pct(list.filter((r) => r.ok).length, list.length),
    closeness: list.length ? Math.round((1000 * list.reduce((a, r) => a + r.closeness, 0)) / list.length) / 1000 : null });
  const langs = [...new Set(results.map((r) => r.lang))];
  return { ...of(results), byLang: Object.fromEntries(langs.map((l) => [l, of(results.filter((r) => r.lang === l))])) };
}

/** Checks and stores one run. Returns { id, summary } or { error }. */
export function saveRun({ condition, device, results } = {}) {
  if (!Array.isArray(results) || !results.length || results.length > 60) return { error: 'results must be a list of 1-60 sentences' };
  const clean = results.map((r) => ({ lang: str(r.lang, 8), said: str(r.said, 300), heard: str(r.heard, 300), expect: str(r.expect, 20),
    got: r.got == null ? null : str(r.got, 20), ok: r.ok === true, closeness: Math.max(0, Math.min(1, Number(r.closeness) || 0)) }));
  const run = { id: `st-${Date.now().toString(36)}`, at: new Date().toISOString(), condition: str(condition, 40), device: str(device, 120), summary: summary(clean), results: clean };
  runs.push(run);
  if (persist) {
    try { mkdirSync(dirname(STORE), { recursive: true }); appendFileSync(STORE, `${JSON.stringify(run)}\n`); } catch (e) { console.error('speech test not saved:', e.message); }
  }
  return { id: run.id, summary: run.summary };
}

/** Every run, newest first: when, where, the score, and the sentences that failed. */
export const listRuns = () => runs.slice().reverse().map((r) => ({ id: r.id, at: r.at, condition: r.condition, device: r.device, summary: r.summary,
  failures: r.results.filter((x) => !x.ok).map((x) => ({ lang: x.lang, said: x.said, heard: x.heard, expect: x.expect, got: x.got })) }));
