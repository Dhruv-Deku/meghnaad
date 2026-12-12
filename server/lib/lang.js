// MEGHNAAD's rules read Hindi, Gujarati and English. Any other language Sarvam knows goes through
// Sarvam translation: the farmer's words into English, MEGHNAAD's answer back into their language.
// Without a Sarvam key, the LLM (when its key is set) translates those other languages instead; Hindi,
// Gujarati and English never wait for it. If translation fails, MEGHNAAD answers in English rather than not at all.
import { sarvamEnabled, translate, ALL_LANGS } from './sarvam.js';
import { askLLM, llmEnabled, keepsNumbers } from './llm.js';

const READ = new Set(['hi-IN', 'gu-IN', 'en-IN']);      // the rules understand these directly
const SPEAK = new Set(['hi-IN', 'en-IN']);               // the Sabha's and the parser's own sentences

export const LANG_NAMES = {
  'hi-IN': 'Hindi', 'gu-IN': 'Gujarati', 'en-IN': 'English', 'bn-IN': 'Bengali', 'ta-IN': 'Tamil', 'te-IN': 'Telugu',
  'kn-IN': 'Kannada', 'ml-IN': 'Malayalam', 'mr-IN': 'Marathi', 'pa-IN': 'Punjabi', 'od-IN': 'Odia', 'as-IN': 'Assamese',
  'ur-IN': 'Urdu', 'ne-IN': 'Nepali', 'kok-IN': 'Konkani', 'ks-IN': 'Kashmiri', 'sd-IN': 'Sindhi', 'sa-IN': 'Sanskrit',
  'sat-IN': 'Santali', 'mni-IN': 'Manipuri (Meitei)', 'brx-IN': 'Bodo', 'mai-IN': 'Maithili', 'doi-IN': 'Dogri',
};

export const readsNatively = (lang) => !lang || READ.has(lang);
export const speaksNatively = (lang) => !lang || SPEAK.has(lang);
export const knownLang = (lang) => ALL_LANGS.includes(lang);
/** Sarvam for any of its languages; else the LLM, only for languages the rules can't read themselves. */
const viaLLM = (lang) => !sarvamEnabled() && llmEnabled() && !READ.has(lang);
export const canTranslate = (lang) => knownLang(lang) && (sarvamEnabled() || viaLLM(lang));

// Each sentence is translated once; MEGHNAAD's fixed lines repeat a lot.
const memo = new Map();
async function llmTranslate(text, source, target) {
  const key = `${source}>${target}:${text}`;
  if (memo.has(key)) return memo.get(key);
  const out = await askLLM({
    system: `You translate short messages for a farmers' phone assistant in India. Translate the user's text from ${LANG_NAMES[source]} to ${LANG_NAMES[target]}, `
      + 'in the plain everyday words a village farmer uses, written in that language\'s own script. Keep every number, unit, phone number and place name exactly as it is. '
      + 'Reply with the translation only, nothing else.',
    user: text, timeoutMs: 14_000,
  });
  // Only the translation: the model sometimes adds a reply of its own after a blank line.
  const clean = out?.trim().split(/\n\s*\n/)[0].replace(/^["“'«]+|["”'»]+$/g, '').trim() || null;
  if (clean) {
    memo.set(key, clean);
    if (memo.size > 2000) memo.delete(memo.keys().next().value);
  }
  return clean;
}

/** The farmer's words in English, for the rules (unchanged for Hindi, Gujarati and English). */
export async function toEnglish(text, lang) {
  if (readsNatively(lang) || !canTranslate(lang) || !text) return text;
  try {
    if (viaLLM(lang)) return (await llmTranslate(text, lang, 'en-IN')) ?? text;
    return await translate(text, { source: lang, target: 'en-IN' });
  } catch { return text; }
}

/** An English sentence in the farmer's language; English again if a number would change or translation fails. */
export async function fromEnglish(text, lang) {
  if (!text || lang === 'en-IN' || !canTranslate(lang)) return text;
  try {
    const out = viaLLM(lang) ? await llmTranslate(text, 'en-IN', lang) : await translate(text, { source: 'en-IN', target: lang });
    return out && keepsNumbers(text, out) ? out : text;
  } catch { return text; }
}
