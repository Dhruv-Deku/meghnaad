// What MEGHNAAD remembers about each farmer, between sentences and between calls: the name they gave and the last few
// things they asked, with the answer. A cry for help is never kept. Kept in server/state/memory.json (the volume), so a
// caller who rings again is greeted by name and the AI understands "usko kya khilaun?" from what came before.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.MEMORY_FILE ?? join(SERVER_DIR, 'state', 'memory.json');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';
const KEEP = 8;                       // turns kept per farmer
const RECENT_MS = 30 * 60 * 1000;     // what counts as "this conversation" for the AI

const mem = new Map();                // farmerId -> { name, turns: [{ said, answer, intent, subtype, crop, at }], seenAt }
if (persist && existsSync(FILE)) {
  try { for (const [k, v] of Object.entries(JSON.parse(readFileSync(FILE, 'utf8')))) mem.set(k, v); } catch { /* start empty */ }
}
let timer = null;
function save() {
  if (!persist || timer) return;
  timer = setTimeout(() => {
    timer = null;
    try { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, JSON.stringify(Object.fromEntries(mem))); } catch (e) { console.error('memory not saved:', e.message); }
  }, 500);
}
const entry = (id) => { let e = mem.get(id); if (!e) { e = { name: null, turns: [], seenAt: null }; mem.set(id, e); } return e; };

/** Everything remembered about a farmer (a copy). */
export function recall(id) {
  const e = mem.get(id);
  return e ? { name: e.name, lang: e.lang ?? null, turns: e.turns.map((t) => ({ ...t })), seenAt: e.seenAt } : { name: null, lang: null, turns: [], seenAt: null };
}

/** The last few exchanges of this conversation (the last 30 minutes), oldest first, for the AI. */
export function recent(id, n = 3, now = Date.now()) {
  return recall(id).turns.filter((t) => now - Date.parse(t.at) < RECENT_MS).slice(-n);
}

export function rememberName(id, name) {
  const clean = String(name ?? '').trim().slice(0, 20);
  if (!id || !/^[\p{L} ]{2,20}$/u.test(clean)) return;
  entry(id).name = clean[0].toUpperCase() + clean.slice(1);
  save();
}

/** The language a caller speaks ("ta-IN"), so the next call opens in it. */
export function rememberLang(id, lang) {
  if (!id || !/^[a-z]{2,3}-IN$/.test(String(lang))) return;
  entry(id).lang = lang;
  save();
}

/** One exchange. Safety answers (distress, poison, snake bite) are never kept: not even that they happened. */
export function rememberTurn(id, { said, answer = null, intent = null, subtype = null, crop = null } = {}) {
  if (!id || !said || intent === 'safety') return;
  const e = entry(id);
  e.turns.push({ said: String(said).slice(0, 200), answer: answer ? String(answer).slice(0, 240) : null, intent, subtype, crop, at: new Date().toISOString() });
  if (e.turns.length > KEEP) e.turns.splice(0, e.turns.length - KEEP);
  save();
}

/** A call (or a visit) started: when the farmer was last seen is what makes them a returning caller. */
export function seen(id) {
  const e = entry(id);
  const before = e.seenAt;
  e.seenAt = new Date().toISOString();
  save();
  return before;
}

/** For tests. */
export function resetMemory() { mem.clear(); }
