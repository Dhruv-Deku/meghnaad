// Rule-based parser: a spoken rain report ("aadha ghanta tez hui, phir halki, mitti ek
// bitta geeli") -> structured report + read-back + one clarifying question.
// Works with no keys. Every number here comes from the dialect dictionary in lexicon.js.
import {
  CHAT_MAP, SCRIPT_MAP, NUMBERS, FRACTION_HOURS, HOUR_WORDS, MINUTE_WORDS, INTENSITY, MISSED_CALLS,
  SEGMENT_SPLIT, NEGATION, WATER, STANDING, DEEP_WATER, FIELD_FULL, DEPTH_UNITS,
  SOIL_DRY, SOIL_SURFACE, SOIL_SATURATED, SOIL_WET,
} from './lexicon.js';

const RATE = Object.fromEntries(INTENSITY.map((i) => [i.key, i.rate]));
const NUM = `(\\d+(?:\\.\\d+)?|${Object.keys(NUMBERS).join('|')})`;
const toNum = (w) => (/^\d/.test(w) ? parseFloat(w) : NUMBERS[w]);

export function normalise(text) {
  let t = String(text ?? '');
  for (const [native, roman] of Object.entries(SCRIPT_MAP)) t = t.split(native).join(` ${roman} `);
  // \p{M} keeps Devanagari and Gujarati vowel signs: "ठीक" stays one word, not "ठ क".
  t = t.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s,;.!?']/gu, ' ');
  // Chat shorthand, token by token; punctuation stays where it was.
  return t.split(/(\s+|[,;.!?])/).map((w) => (Object.hasOwn(CHAT_MAP, w) ? CHAT_MAP[w] : w)).join('').replace(/\s+/g, ' ').trim();
}

function durationOf(seg) {
  let m;
  // "2-3 ghante", "do teen ghante", "2 se 3 ghante": the middle of the range
  if ((m = seg.match(new RegExp(`\\b${NUM}\\s*(?:-|se|ya|to|or|\\s)\\s*${NUM}\\s*(?:${HOUR_WORDS})\\b`)))) {
    const a = toNum(m[1]), b = toNum(m[2]);
    if (b > a && b - a <= 3) return Math.round(((a + b) / 2) * 60);
  }
  if ((m = seg.match(new RegExp(`\\b(${Object.keys(FRACTION_HOURS).join('|')})\\s*(?:an\\s+)?(?:${HOUR_WORDS})\\b`)))) {
    return Math.round(FRACTION_HOURS[m[1]] * 60);
  }
  if ((m = seg.match(new RegExp(`\\b${NUM}\\s*(?:${HOUR_WORDS})\\b`)))) return Math.round(toNum(m[1]) * 60);
  if ((m = seg.match(new RegExp(`\\b${NUM}\\s*(?:${MINUTE_WORDS})\\b`)))) return Math.round(toNum(m[1]));
  if (/\b(an hour|one hour)\b/.test(seg)) return 60;
  if (/\b(puri raat|poori raat|saari raat|sari raat|raat bhar|raatbhar|aakhi raat|all night|whole night)\b/.test(seg)) return 360;
  if (/\braat (\S+ )?(subah|savar|savaar)\b/.test(seg)) return 360;     // "raat se subah tak" / "raat thi savar sudhi"
  if (/\b(thodi der|thodi vaar|thodi var|a little while|short while)\b/.test(seg)) return 15;
  if (/\b(poora din|pura din|poore din|saara din|sara din|din bhar|dinbhar|aakho divas|aakha divas|aakhi divas|all day|whole day|subah se shaam)\b/.test(seg)) return 600;
  // "subah 5 baje se 7 baje tak", "5 vagye thi 7 vagye": clock hours, 12-hour clock
  if ((m = seg.match(new RegExp(`\\b${NUM}\\s*(?:baje|vagye|o'?clock)?\\s*(?:se|thi|to|till)\\s*${NUM}\\s*(?:baje|vagye|o'?clock)`)))) {
    const h = ((toNum(m[2]) - toNum(m[1])) % 12 + 12) % 12;
    if (h > 0) return h * 60;
  }
  return null;
}

// "50 mm baarish", "2 inch varsad": the farmer's own measurement. Inches next to soil words are soil depth.
const FRACTION = `(?:${Object.keys(FRACTION_HOURS).join('|')})`;
const AMOUNT_MM = new RegExp(`\\b(${NUM.slice(1, -1)}|${FRACTION})\\s*(?:mm|millimet(?:er|re)s?)\\b`);
const AMOUNT_IN = new RegExp(`\\b(${NUM.slice(1, -1)}|${FRACTION})\\s*(?:inch|inches|inchi)\\b`);
const amountNum = (w) => FRACTION_HOURS[w] ?? toNum(w);           // "dhai inch" = 2.5, "aadha inch" = 0.5
const SOIL_WORDS = /\b(mitti|mati|geeli|gili|bhini|bheegi|soil|wet|bitta|vent|damp)\b/;

function amountOf(segments) {
  for (const seg of segments) {
    let m;
    if ((m = seg.match(AMOUNT_MM))) return { mm: round1(amountNum(m[1])), said: `${amountNum(m[1])} mm`, match: m[0] };
    if ((m = seg.match(AMOUNT_IN)) && !SOIL_WORDS.test(seg)) return { mm: round1(amountNum(m[1]) * 25.4), said: `${amountNum(m[1])} inch`, match: m[0] };
  }
  return null;
}

function intensityOf(seg) {
  return INTENSITY.find((i) => i.re.test(seg))?.key ?? null;
}

function soilOf(text) {
  for (const u of DEPTH_UNITS) {
    const m = text.match(new RegExp(`\\b(?:(aadha|aadhe|half|${NUM})\\s+)?(?:${u.re.source.slice(2, -2)})\\b`));
    if (m) {
      const n = m[1] ? (['aadha', 'aadhe', 'half'].includes(m[1]) ? 0.5 : toNum(m[1])) : 1;
      return depthClass(n * u.cm);
    }
  }
  if (SOIL_SATURATED.test(text)) return depthClass(35);
  if (SOIL_SURFACE.test(text)) return depthClass(5);
  if (SOIL_DRY.test(text) && !SOIL_WET.test(text)) return depthClass(0);
  if (SOIL_WET.test(text)) return { soilClass: 'wet', soilDepthCm: null };
  return { soilClass: null, soilDepthCm: null };
}

function depthClass(cm) {
  const soilClass = cm <= 0 ? 'dry' : cm < 10 ? 'damp_surface' : cm < 30 ? 'wet_20cm' : 'saturated';
  return { soilClass, soilDepthCm: cm };
}

function waterloggingOf(segments) {
  for (const seg of segments) {
    const s = seg.replace(/\s+(?:na|naa)$/, '');          // "...khet mein, na?" asks agreement, it is not "not"
    if (DEEP_WATER.test(s) && !NEGATION.test(s)) return true;
    if (FIELD_FULL.test(s)) return !NEGATION.test(s);
    if (WATER.test(s) && STANDING.test(s)) return !NEGATION.test(s);
  }
  return null;
}

/**
 * @param {{ text?: string, missedCalls?: number, lang?: string }} input
 * @returns {{ report, readBack, clarify }}
 */
export function parseReport({ text = '', missedCalls = null, lang = 'hi-IN' } = {}) {
  const t = normalise(text);
  const segments = t.split(SEGMENT_SPLIT).map((s) => s?.trim()).filter(Boolean);

  // Walk the sentence segment by segment: "aadha ghanta tez, phir halki" -> two parts.
  const parts = [];
  for (const seg of segments) {
    const durationMin = durationOf(seg);
    const intensity = intensityOf(seg);
    if (durationMin != null || intensity) parts.push({ durationMin, intensity });
  }
  const callIntensity = MISSED_CALLS[missedCalls] ?? null;
  const main = parts.find((p) => p.intensity)?.intensity ?? callIntensity;
  for (const p of parts) if (p.durationMin != null && !p.intensity) p.intensity = main;

  const timed = parts.filter((p) => p.durationMin != null);
  const durationMin = timed.length ? timed.reduce((a, p) => a + p.durationMin, 0) : null;
  // A measured amount the farmer says beats any estimate from duration x intensity.
  const amount = amountOf(segments);
  const rainMm = amount ? amount.mm
    : timed.length && timed.every((p) => p.intensity)
      ? round1(timed.reduce((a, p) => a + (p.durationMin / 60) * RATE[p.intensity], 0))
      : main ? round1(0.5 * RATE[main]) : null;            // no duration yet: assume 30 min, mark provisional
  const provisional = !amount && !timed.length;

  const { soilClass, soilDepthCm } = soilOf(amount ? t.replace(amount.match, ' ') : t);
  const waterlogging = waterloggingOf(segments);

  const confidence = round2(
    (durationMin != null || amount ? 0.3 : 0) +
    (parts.some((p) => p.intensity) || amount ? 0.3 : callIntensity ? 0.15 : 0) +
    (soilClass ? 0.2 : 0) +
    (waterlogging != null ? 0.2 : 0));

  const report = {
    durationMin, intensity: main, rainMm, amountSaid: amount?.said ?? null, provisional, soilClass, soilDepthCm, waterlogging,
    confidence, original: text, parts, source: 'rule-parser',
    flags: plausibilityFlags(rainMm, durationMin),
  };
  return { report, readBack: readBack(report, lang), clarify: clarify(report, lang) };
}

function plausibilityFlags(rainMm, durationMin) {
  const flags = [];
  if (rainMm != null && durationMin) {
    const rate = rainMm / (durationMin / 60);
    if (rate > 150) flags.push('implausible_rate');
  }
  if (rainMm != null && rainMm > 400) flags.push('implausible_total');
  return flags;
}

const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

// ---------- spoken text ----------
const HI = {
  intensity: { light: 'halki', medium: 'theek-thaak', heavy: 'tez', downpour: 'moosladhaar' },
  duration(min) {
    return { 15: 'pandrah minute', 30: 'aadha ghanta', 45: 'paun ghanta', 60: 'ek ghanta', 75: 'sava ghanta',
      90: 'dedh ghanta', 120: 'do ghante', 150: 'dhai ghante', 180: 'teen ghante', 360: 'poori raat', 600: 'poora din' }[min]
      ?? (min % 60 === 0 ? `${min / 60} ghante` : `${min} minute`);
  },
  soil(r) {
    if (r.soilClass === 'dry') return 'mitti sookhi';
    if (r.soilClass === 'saturated') return 'mitti poori bheegi';
    if (r.soilClass === 'damp_surface') return 'mitti upar se geeli';
    if (r.soilClass === 'wet' || r.soilDepthCm == null) return r.soilClass ? 'mitti geeli' : null;
    return { 10: 'mitti aadha bitta geeli', 20: 'mitti ek bitta geeli', 40: 'mitti do bitte geeli' }[r.soilDepthCm]
      ?? `mitti ${Math.round(r.soilDepthCm)} cm geeli`;
  },
};
const EN = {
  intensity: { light: 'light', medium: 'moderate', heavy: 'heavy', downpour: 'very heavy' },
  duration(min) {
    return { 30: 'half an hour', 60: 'one hour', 90: 'an hour and a half', 120: 'two hours', 360: 'all night', 600: 'all day' }[min]
      ?? (min % 60 === 0 ? `${min / 60} hours` : `${min} minutes`);
  },
  soil(r) {
    if (r.soilClass === 'dry') return 'soil dry';
    if (r.soilClass === 'saturated') return 'soil soaked';
    if (r.soilClass === 'damp_surface') return 'soil damp on top';
    if (r.soilClass === 'wet' || r.soilDepthCm == null) return r.soilClass ? 'soil wet' : null;
    return r.soilDepthCm === 20 ? 'soil wet one hand-span deep' : `soil wet about ${Math.round(r.soilDepthCm)} cm deep`;
  },
};

export function readBack(r, lang = 'hi-IN') {
  const L = lang.startsWith('en') ? EN : HI;
  const bits = [];
  if (r.amountSaid) {
    const mm = r.amountSaid.endsWith('inch') ? ` (${r.rainMm} mm)` : '';
    bits.push(L === EN ? `${r.amountSaid}${mm} of rain` : `${r.amountSaid}${mm} baarish`);
  }
  r.parts.forEach((p, i) => {
    const what = L === EN ? `${L.intensity[p.intensity] ?? ''} rain` : `${L.intensity[p.intensity] ?? ''} baarish`;
    const prefix = i ? (L === EN ? 'then ' : 'phir ') : '';
    bits.push(p.durationMin != null ? `${prefix}${L.duration(p.durationMin)} ${what}`.replace(/\s+/g, ' ')
      : `${prefix}${L.intensity[p.intensity]}`);
  });
  if (!r.parts.length && r.intensity) bits.push(L === EN ? `${L.intensity[r.intensity]} rain` : `${L.intensity[r.intensity]} baarish`);
  const soil = L.soil(r);
  if (soil) bits.push(soil);
  if (r.waterlogging === true) bits.push(L === EN ? 'water standing in the field' : 'khet mein paani bhara');
  if (r.waterlogging === false) bits.push(L === EN ? 'no standing water' : 'paani nahi ruka');
  if (!bits.length) return null;
  return L === EN ? `I heard: ${bits.join(', ')}. Is that right?` : `Maine suna: ${bits.join(', ')}. Sahi hai?`;
}

export function clarify(r, lang = 'hi-IN') {
  const en = lang.startsWith('en');
  if (r.durationMin == null && !r.amountSaid) return en ? 'How long did it rain? Less than an hour, or more?' : 'Baarish kitni der hui? Ek ghante se kam ya zyada?';
  if (!r.intensity && !r.amountSaid) return en ? 'Was it light, heavy, or a downpour?' : 'Halki thi, tez thi, ya moosladhaar?';
  if (!r.soilClass) return en ? 'How wet is the soil? About one hand-span deep?' : 'Mitti kitni geeli hai? Ek bitta?';
  return null;
}

// ---------- optional LLM help for messy sentences ----------
const INTENSITIES = ['light', 'medium', 'heavy', 'downpour'];

/**
 * Fill only the fields the rules missed with values an LLM read from the sentence, then recompute
 * everything numeric with our own rates. The LLM supplies words-to-fields, never millimetres.
 */
export function mergeLLMFields(report, f, lang = 'hi-IN') {
  if (!f || typeof f !== 'object') return null;
  const r = { ...report, parts: [...report.parts] };
  let used = false;
  if (r.durationMin == null && Number.isFinite(f.durationMin) && f.durationMin > 0 && f.durationMin <= 1440) { r.durationMin = Math.round(f.durationMin); used = true; }
  if (!r.intensity && INTENSITIES.includes(f.intensity)) { r.intensity = f.intensity; used = true; }
  if (r.soilDepthCm == null && Number.isFinite(f.soilDepthCm) && f.soilDepthCm >= 0 && f.soilDepthCm <= 100) {
    Object.assign(r, depthClass(f.soilDepthCm)); used = true;
  }
  if (r.waterlogging == null && typeof f.waterlogging === 'boolean') { r.waterlogging = f.waterlogging; used = true; }
  if (!used) return null;
  if (!r.parts.length && r.durationMin != null && r.intensity) r.parts = [{ durationMin: r.durationMin, intensity: r.intensity }];
  if (r.durationMin != null && r.intensity) { r.rainMm = round1((r.durationMin / 60) * RATE[r.intensity]); r.provisional = false; }
  r.confidence = round2((r.durationMin != null ? 0.3 : 0) + (r.intensity ? 0.3 : 0) + (r.soilClass ? 0.2 : 0) + (r.waterlogging != null ? 0.2 : 0));
  r.flags = plausibilityFlags(r.rainMm, r.durationMin);
  r.source = 'rule-parser+llm';
  return { report: r, readBack: readBack(r, lang), clarify: clarify(r, lang) };
}

export const LLM_PARSE_PROMPT = `Extract a farmer's spoken rain report into JSON. Hindi, Gujarati and English are mixed.
Units: bitta/vent = hand-span about 20 cm of wet soil; takhna = ankle-deep water; aadha ghanta = 30 minutes.
Reply with JSON only, using null when not said:
{"durationMin": number|null, "intensity": "light"|"medium"|"heavy"|"downpour"|null, "soilDepthCm": number|null, "waterlogging": true|false|null}`;
