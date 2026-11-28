// Thunder counter (docs/TEAM-GUIDE.md §3 item 8, §10 F): seconds from the flash to the thunder × 0.343 km.
export const KM_PER_SECOND = 0.343;
export const DANGER_KM = 8;

export const thunderKm = (seconds) => Math.max(0, Number(seconds) || 0) * KM_PER_SECOND;
export const isDanger = (km) => km < DANGER_KM;

const tokens = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[.,!?।"'“”]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

const LIGHTNING = ['bijli', 'bijlee', 'chamak', 'chamki', 'lightning', 'flash', 'बिजली', 'चमक', 'चमकी', 'વીજળી', 'વીજ'];
const THUNDER = ['garj', 'garaj', 'kadak', 'thunder', 'गरज', 'गरजा', 'कड़क', 'ગાજ', 'ગર્જ'];

const has = (text, words) => tokens(text).some((t) => words.some((w) => t.startsWith(w)));
export const isLightningWord = (text) => has(text, LIGHTNING);
export const isThunderWord = (text) => has(text, THUNDER);

/** The spoken warning: Roman text for the screen, Devanagari for the Hindi voice. */
export function warningLine(km) {
  const d = (Math.round(km * 10) / 10).toFixed(1);
  return {
    text: `Bijli ${d} km door hai. Turant khet se niklo!`,
    say: `बिजली ${d} किलोमीटर दूर है। तुरंत खेत से निकलो!`,
    lang: 'hi-IN',
  };
}
