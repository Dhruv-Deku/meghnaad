// "Beat the Sabha": the room votes sow or wait on a real past day, then sees what actually happened.
// The day is the Time Machine's false start (IMD gauges): a big rain, then a long dry spell.
import { timeMachine } from '../routes/timemachine.js';

let round = null;

function addDays(d, n) { return new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10); }
// 2015-06-25 -> "25 June 2015", for a room reading a big screen.
const human = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The question and the answer, both from the Time Machine's real data. Null if that data is missing. */
function story() {
  const tm = timeMachine();
  if (!tm) return null;
  const fs = tm.falseStart;
  const rainDay = addDays(fs.sowDate, -1);
  const advice = tm.days.find((d) => d.date === fs.sowDate)?.advice ?? null;
  return {
    question: { place: tm.place, date: rainDay, rainMm: fs.sowRainMm, crop: 'groundnut',
      text: `${tm.place}, ${human(rainDay)}. ${fs.sowRainMm} mm of rain fell in one day. Farmers sow groundnut on rain like this. Sow tomorrow, or wait?` },
    outcome: { sowDate: fs.sowDate, dryDays: fs.dryDays,
      text: `From ${human(fs.dryFrom)}, ${fs.dryDays} days in a row had almost no rain (each under 2.5 mm). Seed sown on ${human(fs.sowDate)} dried in the soil.`,
      meghnaad: advice, meghnaadNote: 'What MEGHNAAD would have said with a correct 10-day forecast (hindsight replay).',
      storm: tm.storm ? `A tropical storm passed ${tm.storm.closestKm} km away on ${human(tm.storm.closest.slice(0, 10))} (${tm.storm.source}).` : null },
    source: tm.source,
  };
}

function view() {
  if (!round) return { round: null };
  const tally = { sow: 0, wait: 0 };
  for (const c of round.votes.values()) tally[c] += 1;
  return { round: { id: round.id, openedAt: round.openedAt, question: round.story.question, tally, revealed: round.revealed,
    outcome: round.revealed ? round.story.outcome : null, source: round.story.source } };
}

export const currentVote = view;

export function openVote() {
  const s = story();
  if (!s) return null;
  round = { id: Date.now().toString(36), openedAt: new Date().toISOString(), story: s, votes: new Map(), revealed: false };
  return view();
}

/** One vote per phone (voter id); a phone may change its vote until the reveal. */
export function castVote({ roundId, choice, voter }) {
  if (!round || round.id !== roundId) return { error: 'no open vote with that id', status: 409 };
  if (round.revealed) return { error: 'the answer is already out', status: 409 };
  if (!['sow', 'wait'].includes(choice)) return { error: 'choice must be sow or wait', status: 400 };
  if (typeof voter !== 'string' || !/^[\w-]{6,64}$/.test(voter)) return { error: 'voter must be an id of 6-64 letters, digits, _ or -', status: 400 };
  if (!round.votes.has(voter) && round.votes.size >= 2000) return { error: 'this vote is full', status: 429 };
  round.votes.set(voter, choice);
  return view();
}

export function revealVote() {
  if (!round) return null;
  round.revealed = true;
  return view();
}

export function closeVote() {
  round = null;
  return view();
}
