// The demo farmer from docs/TEAM-GUIDE.md §9.
export const FARMER = Object.freeze({
  id: 'ramesh',
  name: 'Ramesh',
  village: 'Chital',
  district: 'Amreli',
  lat: 21.7402,
  lon: 71.2268,
  crop: 'groundnut',
  lang: 'hi-IN',
});

/** Every language Sarvam hears and translates. MEGHNAAD's rules read the first three directly; the rest go
 *  through Sarvam translation, so they appear only when /api/config lists them (a Sarvam key is set). */
export const LANGUAGES = [
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'gu-IN', label: 'ગુજરાતી' },
  { code: 'en-IN', label: 'English' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'te-IN', label: 'తెలుగు' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'മലയാളം' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ' },
  { code: 'od-IN', label: 'ଓଡ଼ିଆ' },
  { code: 'as-IN', label: 'অসমীয়া' },
  { code: 'ur-IN', label: 'اردو' },
  { code: 'ne-IN', label: 'नेपाली' },
  { code: 'mai-IN', label: 'मैथिली' },
  { code: 'kok-IN', label: 'कोंकणी' },
  { code: 'doi-IN', label: 'डोगरी' },
  { code: 'ks-IN', label: 'کٲشُر' },
  { code: 'sd-IN', label: 'سنڌي' },
  { code: 'sa-IN', label: 'संस्कृतम्' },
  { code: 'sat-IN', label: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'mni-IN', label: 'ꯃꯤꯇꯩꯂꯣꯟ' },
  { code: 'brx-IN', label: 'बड़ो' },
];
/** The languages MEGHNAAD's own lines are written in; any other is translated by the server. */
export const NATIVE_LANGS = new Set(['hi-IN', 'gu-IN', 'en-IN']);

/** The languages to offer: those /api/config lists (all of Sarvam's with a key), else the native three. */
export function offeredLanguages(fromConfig) {
  const codes = new Set((fromConfig ?? []).map((l) => l.code));
  return LANGUAGES.filter((l) => NATIVE_LANGS.has(l.code) || codes.has(l.code))
    .map((l) => ({ ...l, voice: NATIVE_LANGS.has(l.code) || (fromConfig ?? []).find((c) => c.code === l.code)?.voice !== false }));
}
