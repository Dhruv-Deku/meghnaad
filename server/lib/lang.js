// MEGHNAAD's rules read Hindi, Gujarati and English. Any other language Sarvam knows goes through
// Sarvam translation: the farmer's words into English, MEGHNAAD's answer back into their language.
// Without a Sarvam key, or if translation fails, MEGHNAAD answers in English rather than not at all.
import { sarvamEnabled, translate, ALL_LANGS } from './sarvam.js';
import { keepsNumbers } from './llm.js';

const READ = new Set(['hi-IN', 'gu-IN', 'en-IN']);      // the rules understand these directly
const SPEAK = new Set(['hi-IN', 'en-IN']);               // the Sabha's and the parser's own sentences

export const readsNatively = (lang) => !lang || READ.has(lang);
export const speaksNatively = (lang) => !lang || SPEAK.has(lang);
export const knownLang = (lang) => ALL_LANGS.includes(lang);
export const canTranslate = (lang) => sarvamEnabled() && knownLang(lang);

/** The farmer's words in English, for the rules (unchanged for Hindi, Gujarati and English). */
export async function toEnglish(text, lang) {
  if (readsNatively(lang) || !canTranslate(lang) || !text) return text;
  try { return await translate(text, { source: lang, target: 'en-IN' }); } catch { return text; }
}

/** An English sentence in the farmer's language; English again if a number would change or Sarvam fails. */
export async function fromEnglish(text, lang) {
  if (!text || lang === 'en-IN' || !canTranslate(lang)) return text;
  try {
    const out = await translate(text, { source: 'en-IN', target: lang });
    return keepsNumbers(text, out) ? out : text;
  } catch { return text; }
}
