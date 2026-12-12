// The real-speech test (#/speechtest): 50 sentences a tester reads aloud on a phone, in a quiet room or a noisy
// hall. Each one is sent to /api/ask twice: as printed (the baseline) and as the phone heard it. A sentence passes
// when the spoken version is sorted the same way as the printed one; the transcript's closeness is measured too.
export const SENTENCES = [
  ['hi-IN', 'दो घंटे मूसलाधार बारिश हुई, खेत में पानी भर गया'],
  ['hi-IN', 'कल बारिश होगी क्या?'],
  ['hi-IN', 'मूंगफली अभी बोऊं या रुकूं?'],
  ['hi-IN', 'आधा घंटा तेज़ बारिश हुई, मिट्टी एक बित्ता गीली है'],
  ['hi-IN', 'आज बिल्कुल बारिश नहीं हुई'],
  ['hi-IN', 'ओले गिरे हैं, फसल खराब हो गई'],
  ['hi-IN', 'गेहूं अभी बो दूं?'],
  ['hi-IN', 'इस हफ्ते बारिश कब आएगी?'],
  ['hi-IN', 'बोतल में तीन निशान'],
  ['hi-IN', 'बिजली गिरी, खेत में बकरी मर गई'],
  ['hi-IN', 'जीरा बोने का सही समय कब है?'],
  ['hi-IN', 'कल हवा कितनी तेज़ रहेगी?'],
  ['hi-IN', 'सिंचाई करूं या नहीं?'],
  ['hi-IN', 'कपास में सुंडी लगी है, कौन सी दवा डालूं?'],
  ['hi-IN', 'पीएम किसान का पैसा कब आएगा?'],
  ['hi-IN', 'रात भर हल्की बारिश हुई'],
  ['hi-IN', 'टमाटर कितने दिन में तैयार होता है?'],
  ['hi-IN', 'मानसून कब आएगा?'],
  ['hi-IN', 'राजकोट में कल बारिश होगी?'],
  ['hi-IN', 'कल पाला पड़ेगा क्या?'],
  ['hi-IN', 'मेरे बेटे ने कीटनाशक पी लिया'],
  ['hi-IN', 'कल कितनी बारिश हुई थी?'],
  ['hi-IN', 'दो इंच बारिश हुई'],
  ['hi-IN', 'चना बोऊं क्या?'],
  ['hi-IN', 'नमस्ते, आप कौन हो?'],
  ['gu-IN', 'બે કલાક ધોધમાર વરસાદ પડ્યો, ખેતરમાં પાણી ભરાયું'],
  ['gu-IN', 'કાલે વરસાદ આવશે?'],
  ['gu-IN', 'મગફળી હમણાં વાવું કે રાહ જોઉં?'],
  ['gu-IN', 'અડધો કલાક જોરદાર વરસાદ પડ્યો'],
  ['gu-IN', 'આજે વરસાદ નથી પડ્યો'],
  ['gu-IN', 'કરા પડ્યા, પાક બગડી ગયો'],
  ['gu-IN', 'ઘઉં હમણાં વાવું?'],
  ['gu-IN', 'આ અઠવાડિયે વરસાદ ક્યારે આવશે?'],
  ['gu-IN', 'બોટલમાં ત્રણ નિશાન'],
  ['gu-IN', 'વીજળી પડી'],
  ['gu-IN', 'જીરું ક્યારે વાવવું?'],
  ['gu-IN', 'કાલે પવન કેટલો રહેશે?'],
  ['gu-IN', 'પિયત આપું કે નહીં?'],
  ['gu-IN', 'કપાસમાં ઈયળ પડી છે, કઈ દવા નાખું?'],
  ['gu-IN', 'એક ઇંચ વરસાદ પડ્યો'],
  ['gu-IN', 'આખી રાત હળવો વરસાદ પડ્યો'],
  ['gu-IN', 'ડુંગળી કેટલા દિવસમાં તૈયાર થાય?'],
  ['gu-IN', 'ચોમાસું ક્યારે આવશે?'],
  ['gu-IN', 'રાજકોટમાં કાલે વરસાદ પડશે?'],
  ['gu-IN', 'કાલે ઠંડી કેટલી રહેશે?'],
  ['gu-IN', 'છોકરાએ ઝેર પી લીધું'],
  ['gu-IN', 'ગઈકાલે કેટલો વરસાદ પડ્યો?'],
  ['gu-IN', 'ચણા વાવું?'],
  ['gu-IN', 'કેમ છો?'],
  ['gu-IN', 'તમે કોણ છો?'],
].map(([lang, text], i) => ({ id: i + 1, lang, text }));

const clean = (s) => String(s ?? '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

/** Edit distance between two strings, by characters. */
export function editDistance(a, b) {
  const s = [...a], t = [...b];
  let prev = Array.from({ length: t.length + 1 }, (_, j) => j);
  for (let i = 1; i <= s.length; i++) {
    const cur = [i];
    for (let j = 1; j <= t.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[t.length];
}

/** How close the transcript is to the printed sentence: 1 = every character right, 0 = nothing alike. */
export function closeness(said, heard) {
  const a = clean(said), b = clean(heard);
  if (!a) return 0;
  return Math.max(0, Math.round((1 - editDistance(a, b) / a.length) * 1000) / 1000);
}

/** One sentence's result: sorted the same way spoken as printed? */
export function scoreOne({ text, lang }, heard, typedIntent, spokenIntent) {
  return { lang, said: text, heard, expect: typedIntent, got: spokenIntent, ok: Boolean(heard) && typedIntent === spokenIntent, closeness: closeness(text, heard) };
}

/** Totals for a run, overall and per language. */
export function summarise(results) {
  const by = (list) => ({
    n: list.length,
    ok: list.filter((r) => r.ok).length,
    pct: list.length ? Math.round((1000 * list.filter((r) => r.ok).length) / list.length) / 10 : null,
    closeness: list.length ? Math.round((1000 * list.reduce((a, r) => a + r.closeness, 0)) / list.length) / 1000 : null,
  });
  const langs = [...new Set(results.map((r) => r.lang))];
  return { ...by(results), byLang: Object.fromEntries(langs.map((l) => [l, by(results.filter((r) => r.lang === l))])) };
}
