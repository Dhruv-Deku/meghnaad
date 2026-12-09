// The side desk: questions other farm apps answer, kept beside MEGHNAAD's rain work, never in its place.
//   schemes  PM-KISAN, crop insurance, Kisan Credit Card, Soil Health Card: fixed sourced lines (data/schemes.json)
//   mandi    today's Agmarknet price, live with a data.gov.in key; without one, where to look, never a made-up number
//   photo    a crop doctor that looks at a photo (needs the LLM key): a likely problem, non-chemical steps, then the KVK
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SERVER_DIR } from './data.js';
import { fetchJson } from './live.js';
import { askLLM, extractJson, llmEnabled } from './llm.js';

const KCC = '1800-180-1551';
const SCHEMES = JSON.parse(readFileSync(join(SERVER_DIR, 'data', 'schemes.json'), 'utf8')).schemes;
const lower = (t) => String(t ?? '').toLowerCase();

/** The scheme a sentence asks about, or null. */
export function schemeIn(text) {
  const t = lower(text);
  return SCHEMES.find((s) => s.words.some((w) => t.includes(w))) ?? null;
}

export function schemeAnswer({ text, lang = 'hi', n }) {
  const s = schemeIn(text);
  if (!s) return null;
  return { kind: 'scheme', scheme: s.id, text: `${n}, ${s.say[lang] ?? s.say.en}`, sources: s.sources.map((x) => `${x.name} (${x.url})`) };
}

export const schemeList = () => SCHEMES.map(({ id, say, sources }) => ({ id, say, sources }));

// ---------- mandi prices ----------

// Words farmers use -> Agmarknet's commodity name.
const COMMODITIES = [
  [/\b(gehun|gehu|gahu|wheat|ghau)\b|गेहूं|गेहूँ|ઘઉં/, 'Wheat'],
  [/\b(sarson|sarso|rai|mustard)\b|सरसों|સરસવ|રાયડો/, 'Mustard'],
  [/\b(kapas|kapaas|cotton)\b|कपास|કપાસ/, 'Cotton'],
  [/\b(moongfali|mungfali|singdana|groundnut|peanut)\b|मूंगफली|મગફળી/, 'Groundnut'],
  [/\b(jeera|jiru|cumin)\b|जीरा|જીરું/, 'Cumin Seed(Jeera)'],
  [/\b(pyaz|pyaaz|kanda|onion)\b|प्याज|ડુંગળી/, 'Onion'],
  [/\b(tamatar|tameta|tomato)\b|टमाटर|ટામેટા/, 'Tomato'],
  [/\b(aloo|aalu|bataka|potato)\b|आलू|બટાકા/, 'Potato'],
  [/\b(bajra|bajri|millet)\b|बाजरा|બાજરી/, 'Bajra(Pearl Millet/Cumbu)'],
  [/\b(chana|chickpea|gram)\b|चना|ચણા/, 'Bengal Gram(Gram)(Whole)'],
  [/\b(soybean|soyabean|soya)\b|सोयाबीन|સોયાબીન/, 'Soyabean'],
  [/\b(makka|makai|maize|corn)\b|मक्का|મકાઈ/, 'Maize'],
  [/\b(dhaan|dhan|paddy|chawal|rice)\b|धान|ડાંગર/, 'Paddy(Dhan)(Common)'],
];
export const PRICE_WORDS = /\b(bhav|bhaav|bhaw|daam|dam|rate|price|prices|mandi|kimat|kimmat|kya bik|bikta|bik raha)\b|भाव|दाम|मंडी|कीमत|ભાવ|મંડી|કિંમત/;
export const commodityIn = (text) => COMMODITIES.find(([re]) => re.test(lower(text)))?.[1] ?? null;

const AGMARKNET = 'https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070';
const MANDI_SOURCE = 'Agmarknet daily market prices via data.gov.in (Ministry of Agriculture and Farmers Welfare)';
const asNum = (x) => (x == null || x === '' ? null : Number(x));

/** Today's prices from Agmarknet for a commodity in a state, the farmer's district first. Null without a key or data. */
export async function mandiPrices({ commodity, state, district }) {
  const key = process.env.DATA_GOV_API_KEY;
  if (!key || !commodity || !state) return null;
  const p = new URLSearchParams({ 'api-key': key, format: 'json', limit: '200' });
  p.set('filters[state.keyword]', state);
  p.set('filters[commodity]', commodity);
  const j = await fetchJson(`${AGMARKNET}?${p}`, 8000);
  const rows = (j?.records ?? []).map((r) => ({ market: r.market, district: r.district, date: r.arrival_date, variety: r.variety,
    min: asNum(r.min_price), max: asNum(r.max_price), modal: asNum(r.modal_price) })).filter((r) => r.modal != null);
  if (!rows.length) return null;
  const mine = rows.filter((r) => district && lower(r.district) === lower(district));
  return { rows: (mine.length ? mine : rows).slice(0, 5), inDistrict: mine.length > 0 };
}

const MANDI_SAY = {
  en: (n, c, r, near) => `${n}, at ${r.market} mandi${near ? '' : ` in ${r.district}`} on ${r.date}, ${c} sold for ₹${r.min} to ₹${r.max} a quintal, mostly ₹${r.modal}.`,
  hi: (n, c, r, near) => `${n}, ${r.date} ko ${r.market} mandi${near ? '' : ` (${r.district})`} mein ${c} ₹${r.min} se ₹${r.max} prati quintal bika, zyadatar ₹${r.modal}.`,
  gu: (n, c, r, near) => `${n}, ${r.date} ના રોજ ${r.market} મંડી${near ? '' : ` (${r.district})`} માં ${c} ₹${r.min} થી ₹${r.max} પ્રતિ ક્વિન્ટલ વેચાયો, મોટેભાગે ₹${r.modal}.`,
};
const NO_PRICE = {
  en: (n, c) => `${n}, I don't have today's mandi price${c ? ` for ${c}` : ''}. See agmarknet.gov.in or the eNAM app, or ask the Kisan Call Centre on ${KCC}.`,
  hi: (n, c) => `${n}, aaj ka mandi bhav${c ? ` (${c})` : ''} mere paas nahi hai. agmarknet.gov.in ya eNAM app dekhiye, ya Kisan Call Centre ${KCC} par poochiye.`,
  gu: (n, c) => `${n}, આજનો મંડી ભાવ${c ? ` (${c})` : ''} મારી પાસે નથી. agmarknet.gov.in કે eNAM એપ જુઓ, અથવા કિસાન કૉલ સેન્ટર ${KCC} પર પૂછો.`,
};

export async function mandiAnswer({ text, lang = 'hi', n, state, district }) {
  const commodity = commodityIn(text);
  let found = null;
  try { found = await mandiPrices({ commodity, state, district }); } catch { found = null; }
  if (!found) return { kind: 'mandi', live: false, text: NO_PRICE[lang](n, commodity), sources: [`${MANDI_SOURCE}: no price without a data.gov.in key, or none reported today`] };
  const r = found.rows[0];
  return { kind: 'mandi', live: true, commodity, rows: found.rows, text: MANDI_SAY[lang](n, commodity, r, found.inDistrict), sources: [`${MANDI_SOURCE}, ${r.date}`] };
}

/** A money question on the side desk: a scheme, else a price. Null when it is neither (the helpline line stays). */
export async function sideAnswer({ text, lang, n, state, district }) {
  const s = schemeAnswer({ text, lang, n });
  if (s) return s;
  if (PRICE_WORDS.test(lower(text))) return mandiAnswer({ text, lang, n, state, district });
  return null;
}

// ---------- crop doctor (photo) ----------

export const PHOTO_PROMPT = `You are MEGHNAAD's crop doctor for small farmers in India. Look at the photo and the farmer's words.
Reply with JSON only: {"crop": string|null, "problem": string|null, "confidence": "low"|"medium"|"high",
"signs": string, "steps": [string], "answer": string}.
Write problem, signs, steps and answer in LANGUAGE (crop stays in English).
problem: the most likely problem in plain words, or null if the photo shows no plant, leaf, fruit, soil or pest problem.
signs: one sentence on what in the photo points to it. steps: at most 3 non-chemical steps (remove and destroy sick leaves,
drain standing water, check neighbouring plants...). answer: 2 or 3 short sentences, all in LANGUAGE, for a phone call,
the last one telling the farmer (in LANGUAGE) to show the plant at the KVK or call the Kisan Call Centre ${KCC}.
Never name any pesticide, fungicide, insecticide, herbicide or brand, and never give a dose or a price.
If you are not sure, say so and set confidence to low.`;

const PHOTO_BANNED = /\b(ml|millilit\w*|mg|gram per|g\/l|dose|dosage|rupees?|₹|price|[a-z]*(?:cloprid|pyrifos|cozeb|dazim|methrin|conazole|mectin|thoxam|phosate|quat|thrin)|monocrotophos|mancozeb|carbendazim|acephate|dimethoate|quinalphos|profenofos|phorate|carbofuran|metalaxyl|oxychloride|paraquat|glyphosate|atrazine|tricyclazole|hexaconazole|propiconazole)\b/i;
const LANGS = { en: 'English', hi: 'Hinglish (Hindi in Roman letters)', gu: 'Gujarati (Gujarati script)' };
const PHOTO_FALLBACK = {
  en: `I could not read this photo safely. Show the plant at your KVK or call the Kisan Call Centre on ${KCC}.`,
  hi: `Is photo se main pakka nahi keh sakta. Paudha apne KVK mein dikhaiye ya Kisan Call Centre ${KCC} par call kijiye.`,
  gu: `આ ફોટા પરથી હું ખાતરીથી કહી શકતો નથી. છોડ તમારા KVK માં બતાવો અથવા કિસાન કૉલ સેન્ટર ${KCC} પર ફોન કરો.`,
};
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** { problem, confidence, signs, steps, answer, sources } or { error } when there is no key. */
export async function photoDiagnosis({ image, mime = 'image/jpeg', words = '', crop = null, lang = 'hi', place = null }) {
  if (!llmEnabled()) return { error: 'key not set' };
  const reply = extractJson(await askLLM({ system: PHOTO_PROMPT, timeoutMs: 25_000, user: [
    { type: 'image', source: { type: 'base64', media_type: mime, data: image } },
    { type: 'text', text: JSON.stringify({ LANGUAGE: LANGS[lang] ?? LANGS.en, farmer_said: String(words).slice(0, 400), crop, place }) },
  ] }));
  const sources = ['AI crop doctor from the photo: a likely problem, not a lab diagnosis. Confirm at your KVK or the Kisan Call Centre, 1800-180-1551'];
  const clean = (s) => (typeof s === 'string' && !PHOTO_BANNED.test(s) ? s.trim() : null);
  const answer = clean(reply?.answer);
  if (!reply || !answer) return { problem: null, confidence: 'low', signs: null, steps: [], answer: PHOTO_FALLBACK[lang] ?? PHOTO_FALLBACK.en, sources, safe: true };
  return {
    crop: clean(reply.crop), problem: clean(reply.problem), confidence: ['low', 'medium', 'high'].includes(reply.confidence) ? reply.confidence : 'low',
    signs: clean(reply.signs), steps: (Array.isArray(reply.steps) ? reply.steps : []).map(clean).filter(Boolean).slice(0, 3), answer, sources,
  };
}
