// Stage mode: the presenter drives the app by speaking. Wispr Flow types the spoken words into the stage
// bar; this turns them into one action. Pure, so it can be tested.
//
// The bar hears everything the presenter says, pitch included, so a command must be said as a command: it starts
// with its verb ("open the proof page", "show the seed") or is the bare name of a panel ("thunder"). A sentence
// that merely mentions proof, seed or a story ("here is the proof: thirty years of data") does nothing.
// scripts/stress/finale-eval.mjs measures both: commands understood, and ordinary sentences that fire.

const NUMBERS = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5 };
// The crops the Megh Sabha decides for (server/data/crops.json), with the names a presenter may say.
const CROPS = ['groundnut', 'peanut', 'peanuts', 'moongfali', 'mungfali', 'jeera', 'cumin', 'wheat', 'gehun', 'gehu'];
const CROP_KEY = { peanut: 'groundnut', peanuts: 'groundnut', moongfali: 'groundnut', mungfali: 'groundnut', cumin: 'jeera', gehun: 'wheat', gehu: 'wheat' };

/** "Open the Time Machine." -> "open the time machine" */
export function normalise(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')   // \p{M}: Devanagari and Gujarati vowel signs stay in the word
    .replace(/\s+/g, ' ')
    .trim();
}

// Words around a command that change nothing: "okay MEGHNAAD, open the time machine now, please".
const LEAD = /^(?:(?:ok|okay|alright|right|so|and|now|please|hey|meghnaad|megh naad|meghnad)\s+)+/;
const TAIL = /(?:\s+(?:please|now|thanks|thank you|for me))+$/;
export const commandText = (text) => normalise(text).replace(LEAD, '').replace(TAIL, '').trim();

// A bottle-gauge reading, said as one: it starts with the bottle or the water ("bottle mein 3 nishaan", "paani teen
// nishaan tak", "water up to mark 2"), or is just "<n> marks in the bottle". Sent as a rain report, words as said.
const NUM = '(?:\\d+(?:\\.\\d+)?|one|two|three|four|five|ek|do|teen|char|chaar|paanch|dhai|dedh|aadha)';
const GAUGE = [
  new RegExp(`^(?:bottle|botal|bottal|paani|pani|water|बोतल|બોટલ)\\b.*(?:\\b${NUM}\\b|\\d)`, 'u'),
  new RegExp(`^${NUM} (?:marks?|nishaan|nishan) (?:in|on) (?:the )?bottle$`),
  /^(?:बोतल|બોટલ)/u,
];

const PAGE = { proof: '/proof', evidence: '/evidence', story: '/', home: '/', console: '/console', 'live console': '/console', method: '/how', 'how it decides': '/how', 'how it works': '/how' };
const PAGES = '(proof|evidence|story|home|live console|console|method|how it decides|how it works)';

const RULES = [
  [/^(let (the )?(megh )?sabha argue|let them argue|hear (them|the (megh )?sabha|the council|the debate)( argue)?)$/, () => ({ type: 'debate' })],
  [/^(stop|end) (the )?demo$/, () => ({ type: 'stopDemo' })],
  [/^(watch|run|start|play) (the )?demo$/, () => ({ type: 'startDemo' })],
  [/^(reveal( the (answer|result|truth))?|show (me )?(the )?(answer|truth|result)|what (actually )?happened)$/, () => ({ type: 'voteReveal' })],
  [/^(close|end|stop|hide) (the )?(vote|voting)$/, () => ({ type: 'voteClose' })],
  [/^((lets |let us )?beat the (megh )?sabha|(lets |let us )?(open|start) (the )?vote|lets vote|vote now)$/, () => ({ type: 'voteOpen' })],
  [/^(show (me )?(the )?seeds?( bag)?|(the )?seed bag|what does (a|one) false start cost)$/, () => ({ type: 'seed' })],
  [/^(where is it raining( right)?( now| today)?|wheres it raining( right)?( now| today)?|show (me )?(todays|live) rain|(todays|live) rain|raining now)$/, () => ({ type: 'rainingNow' })],
  [/^(hide|stop showing) (the )?(real|field) (reports|farmers|drops)$/, () => ({ type: 'realReports', on: false })],
  [/^((show|open) (me )?(the )?)?(real|field) (reports|farmers|drops)( this week)?$|^(show (me )?)?(the )?farmers this week$/, () => ({ type: 'realReports', on: true })],
  [/^(pick|choose|take|option|number)\b.*\b(one|two|three|four|five|first|second|third|fourth|fifth|[1-5])\b/, (m, t) => {
    const word = (t.match(/\b(one|two|three|four|five|first|second|third|fourth|fifth|[1-5])\b/) ?? [])[1];
    const crop = CROPS.find((c) => new RegExp(`\\b${c}\\b`).test(t));
    return { type: 'pick', n: NUMBERS[word] ?? Number(word), crop: crop ? (CROP_KEY[crop] ?? crop) : null };
  }],
  [/^((open|show) (me )?(the )?)?time machine$/, () => ({ type: 'tab', tab: 'tm' })],
  [/^((open|show) (me )?(the )?)?thunder( counter)?$/, () => ({ type: 'tab', tab: 'thunder' })],
  [/^((open|show) (me )?(the )?)?data desk$/, () => ({ type: 'tab', tab: 'data' })],
  [/^(hide|close) (the )?phone$/, () => ({ type: 'phone', on: false })],
  [/^(show|open) (the )?phone$/, () => ({ type: 'phone', on: true })],
  [/^(hide|close) (the )?(megh )?sabha$/, () => ({ type: 'sabha', on: false })],
  [/^(show|open) (the )?(megh )?sabha$/, () => ({ type: 'sabha', on: true })],
  [/^((switch to|turn on) )?(dark|night) (mode|theme)$/, () => ({ type: 'theme', dark: true })],
  [/^((switch to|turn on) )?(light|day) (mode|theme)$/, () => ({ type: 'theme', dark: false })],
  [/^((close|hide) (the )?(panel|sheet|card|overlay|this|that|it)( panel)?|(go )?back to (the )?map|show (me )?(the )?map)$/, () => ({ type: 'close' })],
  [new RegExp(`^((open|show|go to|go back to|take me to|back to)( me)? (the )?)?${PAGES}( page)?$`), (m) => ({ type: 'route', path: PAGE[m[5]] })],
  [/^go (back )?home$/, () => ({ type: 'route', path: '/' })],
];

function oneCommand(sentence) {
  const t = commandText(sentence);
  if (!t) return null;
  if (GAUGE.some((re) => re.test(t))) return { type: 'gauge', text: String(sentence).trim() };
  for (const [re, make] of RULES) {
    const m = t.match(re);
    if (m) return make(m, t);
  }
  return null;
}

/**
 * The action a spoken stage command asks for, or null if it is not one. Wispr Flow types whole sentences with their
 * full stops, so each sentence is tried on its own: "Here is the proof. Open the proof page." opens the page once.
 */
export function stageCommand(text) {
  for (const sentence of String(text ?? '').split(/(?<!\d)[.?!।]+|[.?!।]+(?!\d)/)) {
    const c = oneCommand(sentence);
    if (c) return c;
  }
  return null;
}

/** Stage mode is on with ?stage in the address, and stays on for this browser tab. */
export function stageWanted(search = typeof window !== 'undefined' ? window.location.search : '') {
  const q = new URLSearchParams(search);
  try {
    if (q.has('stage')) sessionStorage.setItem('meghnaad-stage', q.get('stage') === '0' ? '0' : '1');
    return sessionStorage.getItem('meghnaad-stage') === '1';
  } catch {
    return q.has('stage') && q.get('stage') !== '0';
  }
}
