// Random conversations against the chat's state machine: whatever happens, in whatever order, it never throws,
// never lands in an unknown phase, always has a line to say when it is waiting for the farmer, and a new
// message always starts a fresh chat from any finished state.
import { describe, it, expect } from 'vitest';
import { callReducer, initialCallState, promptFor, needsListen } from './callFlow.js';

const PHASES = new Set(['idle', 'ringing', 'open', 'routing', 'answer', 'asking', 'clarify', 'readBack', 'whichPart', 'submitting', 'confirmed', 'deciding', 'bye', 'ended', 'error']);
const SAID = ['haan', 'nahi', 'do ghante tez baarish hui', 'kal baarish hogi?', 'ole gire', 'galat hai', '', 'pata nahi', 'der galat hai', 'sab galat', 'moongfali boun?'];
const RESULTS = [
  { intent: 'rain_report' }, { intent: 'rain_report', crop: 'groundnut', question: 'sow', understood: 'it rained' }, { intent: 'decision', crop: 'wheat', question: 'irrigate' },
  { intent: 'decision', crop: null, question: null }, { intent: 'forecast', speech: { text: 'Kal baarish nahi.' }, context: { intent: 'forecast' } },
  { intent: 'done' }, { intent: 'handoff', speech: { text: 'KCC 1800-180-1551' } }, { intent: 'prompt', speech: { text: 'Boliye' } }, {},
];
const report = { durationMin: 120, intensity: 'heavy', rainMm: 60 };

function rng(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

function randomEvent(r, state) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const k = r();
  if (k < 0.08) return { type: 'MISSED_CALL', count: 1 + Math.floor(r() * 3) };
  if (k < 0.14) return { type: 'ANSWER_CALL' };
  if (k < 0.24) return { type: 'START_CHAT', text: pick(SAID), voice: r() < 0.5 };
  if (k < 0.50) return { type: 'HEARD', text: pick(SAID) };
  if (k < 0.60) return { type: 'ASK_RESULT', result: pick(RESULTS) };
  if (k < 0.64) return { type: 'ASK_ERROR' };
  if (k < 0.74) return { type: 'REPORT_RESULT', report, readBack: r() < 0.7 ? 'Maine suna... Sahi hai?' : null, clarify: r() < 0.3 ? 'Mitti kitni geeli hai? Ek bitta?' : null };
  if (k < 0.77) return { type: 'REPORT_ERROR', message: 'down' };
  if (k < 0.83) return { type: 'SILENCE' };
  if (k < 0.88) return { type: 'LISTEN_FAILED', fatal: r() < 0.3 };
  if (k < 0.91) return { type: 'REASK' };
  if (k < 0.94) return { type: 'VOICE', on: r() < 0.5 };
  if (k < 0.97) return { type: 'SET_LANG', lang: pick(['hi-IN', 'gu-IN', 'en-IN', 'ta-IN', 'ur-IN']) };
  return { type: 'HANG_UP' };
}

const RUNS = Number(globalThis.process?.env?.FUZZ) || 4000;   // FUZZ=20000 for the long run

describe('the chat state machine survives anything', () => {
  it(`${RUNS} random conversations of 30 events`, () => {
    const r = rng(42);
    const bad = [];
    for (let run = 0; run < RUNS && bad.length < 5; run++) {
      let s = initialCallState({ farmerId: 'ramesh', lang: 'hi-IN' });
      const trail = [];
      for (let i = 0; i < 30; i++) {
        const ev = randomEvent(r, s);
        trail.push(ev.type);
        s = callReducer(s, ev);
        const p = promptFor(s);
        if (!PHASES.has(s.phase)) bad.push(`phase ${s.phase} after ${trail.join(' > ')}`);
        else if (needsListen(s) && !p?.text) bad.push(`nothing to say in ${s.phase} (${s.lang}) after ${trail.join(' > ')}`);
        else if (p && /undefined|NaN|\[object/.test(String(p.text))) bad.push(`"${p.text}" after ${trail.join(' > ')}`);
        else continue;
        break;
      }
      // from any finished state, a new message starts a fresh chat
      if (['idle', 'confirmed', 'ended', 'error', 'deciding', 'bye'].includes(s.phase)
        && callReducer(s, { type: 'START_CHAT', text: 'kal baarish hogi?' }).phase !== 'routing') bad.push(`no fresh chat from ${s.phase}`);
    }
    expect(bad).toEqual([]);
  }, 120000);
});
