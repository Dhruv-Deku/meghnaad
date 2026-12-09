// The Megh Sabha out loud: each agent says its point in a voice of its own, the Referee names the split and
// decides, then the advice is spoken to the farmer in their language. Pure, so it can be tested.

// What each agent's verdict says about the weather. Whether rain means "sow" depends on the crop (rain is the
// signal for monsoon groundnut, and a reason to wait for jeera), so the split is said about the rain, and the
// Referee's decision says what it means for this crop. Null: the verdict is not about rain.
const WET = new Set(['confirms', 'sees_more', 'rain_seen', 'rain_coming',
  'predicts_rain_soon', 'predicts_wet_season', 'predicts_good_season', 'predicts_good_rabi']);
const DRY = new Set(['dry', 'sees_less', 'dry_spell_likely', 'dry_and_stable', 'predicts_dry_season', 'predicts_crop_loss']);
export const reads = (verdict) => (WET.has(verdict) ? 'wet' : DRY.has(verdict) ? 'dry' : null);

// Each agent's voice: a different installed voice where the computer has several (variant), and its own pitch and pace.
export const VOICES = {
  Satellite: { variant: 0, pitch: 1.2, rate: 1.15 },
  Physics: { variant: 1, pitch: 0.8, rate: 1.05 },
  Crowd: { variant: 2, pitch: 1.05, rate: 1.2 },
  Folk: { variant: 3, pitch: 0.9, rate: 1 },
  Referee: { variant: 4, pitch: 1, rate: 1.05 },     // a fifth voice: the judge is no one's echo
};

const MAX_CHARS = 110;

/** The agent's line, short enough to say aloud: no brackets, no quoted saying, one sentence (two if both are short). */
export function spokenLine(agent) {
  let t = String(agent?.line ?? '').replace(/\s*\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  // Folk quotes the whole saying; say who said it and what it means now, not the quote.
  const quoted = t.match(/^([^:"“]+):\s*["“][^"”]*["”]\s*(.*)$/);
  if (quoted) t = `${quoted[1].trim()} has a saying for this. ${quoted[2]}`.trim();
  const sentences = t.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [t];
  let out = '';
  for (const s of sentences) {
    if (out && (out + s).length > MAX_CHARS) break;
    out += s;
  }
  return out.trim() || t.slice(0, MAX_CHARS);
}

const join = (names) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
const see = (names) => (names.length > 1 ? 'see' : 'sees');

/** The Referee's one line before deciding: where the council splits on the rain, and whose reading wins. */
export function splitLine(agents, referee, crop = null) {
  const wet = agents.filter((a) => reads(a.verdict) === 'wet').map((a) => a.name);
  const dry = agents.filter((a) => reads(a.verdict) === 'dry').map((a) => a.name);
  const by = referee?.drivenBy ?? null;
  const decides = by ? ` ${by} decides what that means${crop ? ` for ${crop}` : ''}.` : '';
  if (wet.length && dry.length) {
    return `The council is split on the rain. ${join(wet)} ${see(wet)} rain; ${join(dry)} ${see(dry)} dry days.${by ? ` I side with ${by}.` : ''}`;
  }
  if (wet.length) return `${join(wet)} ${see(wet)} rain, and no one sees dry days.${decides}`;
  if (dry.length) return `${join(dry)} ${see(dry)} dry days, and no one sees rain.${decides}`;
  return by ? `${by} carries the most weight today.` : '';
}

/** Everything said aloud, in order: [{ who, text, lang, voice }]. The last line is the advice to the farmer. */
export function debateScript(data) {
  if (!data?.agents) return [];
  const lines = data.agents
    .map((a) => ({ who: a.name, text: spokenLine(a), lang: 'en-IN', voice: VOICES[a.name] ?? { pitch: 1, rate: 1 } }))
    .filter((l) => l.text);
  const split = splitLine(data.agents, data.referee, data.scenario?.crop ?? null);
  if (split) lines.push({ who: 'Referee', text: split, lang: 'en-IN', voice: VOICES.Referee });
  if (data.speech?.text) lines.push({ who: 'Referee', text: data.speech.text, lang: data.speech.lang ?? 'hi-IN', voice: VOICES.Referee, advice: true });
  return lines;
}
