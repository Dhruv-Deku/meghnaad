// Call-backs MEGHNAAD promises on a call ("main parso subah 8 baje aapko call karunga"): asked for by the farmer ("kal
// subah yaad dilana"), or offered by MEGHNAAD itself when the Megh Sabha says to wait a few days. Kept in
// server/state/reminders.json; when one is due, exotel.js calls the farmer back (or, without call credentials, sends an
// SMS through the bridge phone). The number stays on the server, like the phone register.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILE = process.env.REMINDERS_FILE ?? join(SERVER_DIR, 'state', 'reminders.json');
const persist = process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT && process.env.MEGHNAAD_OFFLINE !== '1';

let list = [];
if (persist && existsSync(FILE)) { try { list = JSON.parse(readFileSync(FILE, 'utf8')); } catch { list = []; } }
const save = () => { if (!persist) return; try { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, JSON.stringify(list)); } catch (e) { console.error('reminders not saved:', e.message); } };

// ---------- "parso subah", "3 din baad", "kal shaam 5 baje" -> a time in India ----------
const IST = 5.5 * 3600e3;
const NUM = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
/** When a farmer asks to be called (default: tomorrow, 8 in the morning), as { at (ISO), days, hour }. */
export function whenFrom(text, now = new Date()) {
  const t = String(text ?? '').toLowerCase();
  let days = null;
  const n = t.match(/\b(\d{1,2}|ek|do|teen|chaa?r|paa?nch|chhe|che|saat|aath|nau|das|one|two|three|four|five|six|seven)\s+(?:din|dino|days?)\b/);
  if (n) days = Number(n[1]) || NUM[n[1]] || 1;
  else if (/\b(parso|parson|day after tomorrow)\b/.test(t)) days = 2;
  else if (/\b(agle hafte|next week)\b/.test(t)) days = 7;
  else if (/\b(kal|tomorrow)\b/.test(t)) days = 1;
  else if (/\b(aaj|today|tonight)\b/.test(t)) days = 0;
  let hour = /\b(dopahar|afternoon)\b/.test(t) ? 13 : /\b(shaam|sham|evening)\b/.test(t) ? 18 : /\b(raat|night|tonight)\b/.test(t) ? 20 : 8;
  const h = t.match(/\b(\d{1,2})\s*(?:baje|o'?clock|am|pm)\b/);
  if (h) { hour = Number(h[1]); if ((hour <= 7 && !/\b(subah|morning|am)\b/.test(t)) || /\bpm\b/.test(t)) hour = (hour % 12) + 12; }
  const ist = new Date(now.getTime() + IST);
  const at = (d) => new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + d, hour, 0) - IST);
  if (days == null) days = 1;
  if (at(days) <= now) days += 1;                          // "aaj subah" when the morning is gone: tomorrow
  return { at: at(days).toISOString(), days, hour };
}
const part = (h) => (h < 12 ? 'subah' : h < 16 ? 'dopahar' : h < 20 ? 'shaam' : 'raat');
/** "parso subah 8 baje" / "the day after tomorrow at 8 in the morning". */
export function whenLabel({ days, hour }, lang = 'hi') {
  const h12 = hour % 12 || 12;
  if (lang === 'en') {
    const day = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days === 2 ? 'the day after tomorrow' : `in ${days} days`;
    return `${day} at ${h12} ${hour < 12 ? 'in the morning' : hour < 16 ? 'in the afternoon' : hour < 20 ? 'in the evening' : 'at night'}`;
  }
  const day = days === 0 ? 'aaj' : days === 1 ? 'kal' : days === 2 ? 'parso' : `${days} din baad`;
  return `${day} ${part(hour)} ${h12} baje`;
}

// ---------- the list ----------
export function schedule({ num, at, what = null, lang = 'hi-IN', why = 'asked' }) {
  if (!num || !at) return null;
  // one call-back per farmer per day: a new request replaces a waiting one on the same day
  const day = at.slice(0, 10);
  list = list.filter((r) => !(r.num === num && r.status === 'waiting' && r.at.slice(0, 10) === day));
  const item = { id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, num, at, what, lang, why, status: 'waiting', createdAt: new Date().toISOString() };
  list.push(item);
  if (list.length > 2000) list = list.slice(-2000);
  save();
  return item;
}
export const dueReminders = (now = new Date()) => list.filter((r) => r.status === 'waiting' && Date.parse(r.at) <= now.getTime());
export function markReminder(id, status, note = null) {
  const r = list.find((x) => x.id === id);
  if (r) { r.status = status; r.doneAt = new Date().toISOString(); if (note) r.note = note; save(); }
}
/** For the big screen and the status page: no numbers, only when and why. */
export const listReminders = () => list.slice(-50).map(({ num, ...r }) => ({ ...r, caller: `…${String(num).slice(-2)}` }));
export const remindersFor = (num) => list.filter((r) => r.num === num && r.status === 'waiting');
/** "parso subah 8 baje" for a waiting call-back, counted from now. */
export function labelFor(r, lang = 'hi', now = new Date()) {
  const day = (d) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
  const at = new Date(r.at);
  const days = Math.round((Date.parse(day(at)) - Date.parse(day(now))) / 86400e3);
  return whenLabel({ days: Math.max(0, days), hour: new Date(at.getTime() + IST).getUTCHours() }, lang);
}

/** For tests. */
export function resetReminders() { list = []; }
