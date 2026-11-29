// Spoken answers to crop questions, from FAO ECOCROP crop needs and the farmer's district normals (lib/seeds.js).
import { SEEDS, SEEDS_SOURCE, SEEDS_MODEL, climateFor, suitability, windows } from './seeds.js';
import { CROPS } from '../agents/context.js';

// Kharif and rabi crops as the Government of India's Arthapedia (Indian Economic Service) names them.
export const SEASON_SOURCE = 'Arthapedia, Indian Economic Service: Cropping seasons of India (ies.gov.in)';
const SEASON = { rice: 'kharif', maize: 'kharif', jowar: 'kharif', bajra: 'kharif', ragi: 'kharif', tur: 'kharif', soybean: 'kharif',
  groundnut: 'kharif', cotton: 'kharif', wheat: 'rabi', barley: 'rabi', oats: 'rabi', chana: 'rabi', alsi: 'rabi', mustard: 'rabi' };
// Months a season's crops go in: kharif with the monsoon (June-July), rabi as winter starts (October-November).
const SOW_MONTHS = { kharif: [5, 6], rabi: [9, 10] };
// ECOCROP's Brassica juncea is the leafy type (50-100 days); oilseed mustard takes longer, so no number is given.
const NO_CYCLE = new Set(['mustard']);
const KCC = '1800-180-1551';
const MONTHS = {
  hi: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  gu: ['જાન્યુઆરી', 'ફેબ્રુઆરી', 'માર્ચ', 'એપ્રિલ', 'મે', 'જૂન', 'જુલાઈ', 'ઓગસ્ટ', 'સપ્ટેમ્બર', 'ઓક્ટોબર', 'નવેમ્બર', 'ડિસેમ્બર'],
};
const SAY = {
  hi: {
    range: (a, b) => (a === b ? a : `${a} se ${b}`), and: ' aur ',
    kharif: (c) => `${c} kharif ki fasal hai: monsoon ke mausam (July se October) mein ugaai jaati hai.`,
    rabi: (c) => `${c} rabi ki fasal hai: sardi ke mausam (October se March) mein ugaai jaati hai.`,
    tempAll: (d, lo, hi) => `${d} zile mein saal bhar ka taapmaan iske laayak rehta hai (${lo}-${hi}°C).`,
    tempNone: (d, lo, hi) => `${d} zile mein kisi mahine ka ausat taapmaan iski pasand (${lo}-${hi}°C) mein nahi aata.`,
    tempSome: (d, r, lo, hi) => `${d} zile mein ${r} ka taapmaan iske liye sabse achha rehta hai (${lo}-${hi}°C).`,
    nowShort: (m, v) => `Abhi ${m} mein bone par ${v}.`,
    irrig: ', par sinchai chahiye',
    offNow: (m) => `${m} iske bone ka season nahi hai.`,
    now: (n, d, m, c, v) => `${n}, ${d} zile ke 30 saal ke mausam ke hisaab se ${m} mein ${c} bone par ${v}.`,
    v: ['poori fasal ke dauran taapmaan theek rahega', 'taapmaan chal jayega, par sabse achha nahi rahega', 'taapmaan sahi nahi rahega'],
    cold: (m, t, c, lo) => `${m} mein ausat ${t}°C rehta hai, jabki ${c} ko ${lo}°C se upar pasand hai.`,
    heat: (m, t, c, hi) => `${m} mein ausat ${t}°C rehta hai, jabki ${c} ko ${hi}°C tak pasand hai.`,
    frost: (m, t) => `${m} mein raat ${t}°C tak girti hai, paale ka khatra hai.`,
    dry: (k, mm) => `In ${k} mahinon mein yahan lagbhag ${mm} mm baarish hoti hai, isliye sinchai zaroori hogi.`,
    wet: (mm) => `In mahinon mein lagbhag ${mm} mm baarish hoti hai, jo zyada hai; khet se paani nikalne ka raasta rakhein.`,
    better: (r) => `Behtar samay: ${r} mein bona.`,
    hard: 'Yahan ka mausam iske liye mushkil hai.',
    days: (n, c, lo, hi) => `${n}, ${c} ki fasal kism ke hisaab se lagbhag ${lo} se ${hi} din mein tayyar hoti hai.`,
    daysShort: (lo, hi) => `Fasal kism ke hisaab se lagbhag ${lo} se ${hi} din mein tayyar hoti hai.`,
    perennialDays: (n, c) => `${n}, ${c} saalon chalne wali fasal hai; ek baar lagakar kai saal upaj milti hai.`,
    noDays: (n, c) => `${n}, ${c} ki avadhi kism par nirbhar hai; Kisan Call Centre ${KCC} par poochiye.`,
    temp: (n, c, lo, hi, a, b) => `${n}, ${c} ${lo} se ${hi}°C ausat taapmaan mein sabse achhi badhti hai; ${a}°C se neeche ya ${b}°C se upar nahi chalti.`,
    kill: (k) => `${k}°C ka paala ise maar sakta hai.`,
    water: (n, c, lo, hi) => `${n}, ${c} un ilaakon mein achhi hoti hai jahan saal mein ${lo} se ${hi} mm baarish hoti hai.`,
    season: (m, k, mm, cmp) => `${m} mein boyen to agle ${k} mahinon mein yahan lagbhag ${mm} mm baarish hoti hai, ${cmp}.`,
    year: (d, mm, cmp) => `${d} zile mein saal ki ausat baarish ${mm} mm hai, ${cmp}.`,
    cmp: ['isliye sinchai zaroori hogi', 'jo zyada hai, khet mein paani rukne na dein', 'baarish se kaam chal sakta hai'],
    soil: (n, c, tex) => `${n}, ${c} ke liye ${tex} mitti theek hai.`,
    ph: (a, b) => `pH ${a} se ${b} achha.`,
    tex: { heavy: 'bhaari (kaali ya chikni)', medium: 'domat', light: 'halki (retili)', organic: 'jaivik' },
    texAll: 'har tarah ki',
    texJoin: ' ya ',
    drain: { well: 'Paani rukna nahi chahiye.', poorly: 'Ruka paani bhi seh leti hai.', excessive: 'Halki, jaldi sookhne wali mitti bhi chalegi.' },
    salt: 'Khaari mitti bhi seh leti hai.',
    perennial: (n, c, d, v) => `${n}, ${c} saalon chalne wali fasal hai. ${d} zile ka taapmaan iske liye ${v}.`,
    pv: ['theek hai', 'chal jayega, par sabse achha nahi', 'theek nahi hai'],
    plant: 'Paudha lagane ka mahina apni nursery ya KVK se pakka karein.',
    lowRain: (mm, need) => `Yahan saal mein lagbhag ${mm} mm baarish hoti hai, jabki ise ${need} mm se zyada pasand hai; sinchai ke bina mushkil hai.`,
  },
  en: {
    range: (a, b) => (a === b ? a : `${a} to ${b}`), and: ' and ',
    kharif: (c) => `${c} is a kharif crop: grown in the monsoon season (July to October).`,
    rabi: (c) => `${c} is a rabi crop: grown in the winter season (October to March).`,
    tempAll: (d, lo, hi) => `In ${d} district the temperature suits it all year (${lo}-${hi}°C).`,
    tempNone: (d, lo, hi) => `In ${d} district no month's average temperature falls in its best range (${lo}-${hi}°C).`,
    tempSome: (d, r, lo, hi) => `In ${d} district, ${r} has the best temperature for it (${lo}-${hi}°C).`,
    nowShort: (m, v) => `Sown now in ${m}: ${v}.`,
    irrig: ', but it will need irrigation',
    offNow: (m) => `${m} is not its sowing season.`,
    now: (n, d, m, c, v) => `${n}, going by 30 years of ${d} district's weather, if you sow ${c} in ${m}: ${v}.`,
    v: ['the temperature stays right through the crop', 'the temperature is workable, though not the best', 'the temperature will not suit it'],
    cold: (m, t, c, lo) => `${m} averages ${t}°C, while ${c} likes above ${lo}°C.`,
    heat: (m, t, c, hi) => `${m} averages ${t}°C, while ${c} likes up to ${hi}°C.`,
    frost: (m, t) => `${m} nights fall to ${t}°C, so there is a frost risk.`,
    dry: (k, mm) => `These ${k} months bring about ${mm} mm of rain here, so it will need irrigation.`,
    wet: (mm) => `These months bring about ${mm} mm of rain, which is too much; keep a way for water to drain from the field.`,
    better: (r) => `Better time to sow: ${r}.`,
    hard: 'The climate here is hard for it.',
    days: (n, c, lo, hi) => `${n}, ${c} is ready in about ${lo} to ${hi} days, depending on the variety.`,
    daysShort: (lo, hi) => `The crop is ready in about ${lo} to ${hi} days, depending on the variety.`,
    perennialDays: (n, c) => `${n}, ${c} is a perennial crop: planted once, it yields for many years.`,
    noDays: (n, c) => `${n}, how long ${c} takes depends on the variety; ask the Kisan Call Centre on ${KCC}.`,
    temp: (n, c, lo, hi, a, b) => `${n}, ${c} grows best at an average of ${lo} to ${hi}°C; it does not survive below ${a}°C or above ${b}°C.`,
    kill: (k) => `A frost of ${k}°C can kill it.`,
    water: (n, c, lo, hi) => `${n}, ${c} does well where ${lo} to ${hi} mm of rain falls in a year.`,
    season: (m, k, mm, cmp) => `Sown in ${m}, the next ${k} months bring about ${mm} mm of rain here, ${cmp}.`,
    year: (d, mm, cmp) => `${d} district averages ${mm} mm of rain a year, ${cmp}.`,
    cmp: ['so it will need irrigation', 'which is more than it needs, so do not let water stand in the field', 'so rain can carry it'],
    soil: (n, c, tex) => `${n}, ${c} suits ${tex} soil.`,
    ph: (a, b) => `pH ${a} to ${b} is best.`,
    tex: { heavy: 'heavy (black or clay)', medium: 'medium loam', light: 'light (sandy)', organic: 'organic' },
    texAll: 'any',
    texJoin: ' or ',
    drain: { well: 'Water should not stand in the field.', poorly: 'It tolerates standing water.', excessive: 'Light, fast-drying soil also works.' },
    salt: 'It tolerates salty soil.',
    perennial: (n, c, d, v) => `${n}, ${c} is a perennial crop. ${d} district's temperature ${v} for it.`,
    pv: ['is right', 'is workable, though not the best', 'is not right'],
    plant: 'Confirm the planting month with your nursery or KVK.',
    lowRain: (mm, need) => `About ${mm} mm of rain falls here in a year, while it likes over ${need} mm; it is hard without irrigation.`,
  },
  gu: {
    range: (a, b) => (a === b ? a : `${a}થી ${b}`), and: ' અને ',
    kharif: (c) => `${c} ખરીફ પાક છે: ચોમાસામાં (જુલાઈથી ઓક્ટોબર) ઉગાડાય છે.`,
    rabi: (c) => `${c} રવી પાક છે: શિયાળામાં (ઓક્ટોબરથી માર્ચ) ઉગાડાય છે.`,
    tempAll: (d, lo, hi) => `${d} જિલ્લામાં આખું વર્ષ તાપમાન એને માફક આવે છે (${lo}-${hi}°C).`,
    tempNone: (d, lo, hi) => `${d} જિલ્લામાં કોઈ મહિનાનું સરેરાશ તાપમાન એની પસંદ (${lo}-${hi}°C) માં નથી આવતું.`,
    tempSome: (d, r, lo, hi) => `${d} જિલ્લામાં ${r}નું તાપમાન એના માટે સૌથી સારું રહે છે (${lo}-${hi}°C).`,
    nowShort: (m, v) => `હમણાં ${m}માં વાવો તો ${v}.`,
    irrig: ', પણ પિયત જોઈશે',
    offNow: (m) => `${m} એની વાવણીની ઋતુ નથી.`,
    now: (n, d, m, c, v) => `${n}, ${d} જિલ્લાના 30 વર્ષના હવામાન પ્રમાણે ${m}માં ${c} વાવો તો ${v}.`,
    v: ['આખા પાક દરમિયાન તાપમાન બરાબર રહેશે', 'તાપમાન ચાલી જશે, પણ સૌથી સારું નહીં રહે', 'તાપમાન માફક નહીં આવે'],
    cold: (m, t, c, lo) => `${m}માં સરેરાશ ${t}°C રહે છે, જ્યારે ${c}ને ${lo}°C થી વધુ ગમે છે.`,
    heat: (m, t, c, hi) => `${m}માં સરેરાશ ${t}°C રહે છે, જ્યારે ${c}ને ${hi}°C સુધી ગમે છે.`,
    frost: (m, t) => `${m}માં રાત્રે ${t}°C સુધી ઠંડી પડે છે, હિમનું જોખમ છે.`,
    dry: (k, mm) => `આ ${k} મહિનામાં અહીં આશરે ${mm} mm વરસાદ પડે છે, એટલે પિયત જરૂરી રહેશે.`,
    wet: (mm) => `આ મહિનાઓમાં આશરે ${mm} mm વરસાદ પડે છે, જે વધારે છે; ખેતરમાંથી પાણી નિકાલનો રસ્તો રાખજો.`,
    better: (r) => `વધુ સારો સમય: ${r}માં વાવવું.`,
    hard: 'અહીંનું હવામાન એના માટે અઘરું છે.',
    days: (n, c, lo, hi) => `${n}, ${c} જાત પ્રમાણે આશરે ${lo} થી ${hi} દિવસમાં તૈયાર થાય છે.`,
    daysShort: (lo, hi) => `પાક જાત પ્રમાણે આશરે ${lo} થી ${hi} દિવસમાં તૈયાર થાય છે.`,
    perennialDays: (n, c) => `${n}, ${c} વર્ષો સુધી ચાલતો પાક છે; એક વાર વાવ્યા પછી ઘણાં વર્ષ ઉત્પાદન મળે છે.`,
    noDays: (n, c) => `${n}, ${c}નો સમયગાળો જાત પર આધાર રાખે છે; કિસાન કૉલ સેન્ટર ${KCC} પર પૂછો.`,
    temp: (n, c, lo, hi, a, b) => `${n}, ${c} ${lo} થી ${hi}°C સરેરાશ તાપમાનમાં સૌથી સારો થાય છે; ${a}°C થી નીચે કે ${b}°C થી ઉપર ટકતો નથી.`,
    kill: (k) => `${k}°C નું હિમ એને મારી શકે છે.`,
    water: (n, c, lo, hi) => `${n}, ${c} એવા વિસ્તારોમાં સારો થાય છે જ્યાં વર્ષે ${lo} થી ${hi} mm વરસાદ પડે.`,
    season: (m, k, mm, cmp) => `${m}માં વાવો તો પછીના ${k} મહિનામાં અહીં આશરે ${mm} mm વરસાદ પડે છે, ${cmp}.`,
    year: (d, mm, cmp) => `${d} જિલ્લામાં વર્ષે સરેરાશ ${mm} mm વરસાદ પડે છે, ${cmp}.`,
    cmp: ['એટલે પિયત જરૂરી રહેશે', 'જે વધારે છે, ખેતરમાં પાણી ભરાવા ન દેતા', 'એટલે વરસાદથી કામ ચાલી શકે'],
    soil: (n, c, tex) => `${n}, ${c} માટે ${tex} જમીન બરાબર છે.`,
    ph: (a, b) => `pH ${a} થી ${b} સારું.`,
    tex: { heavy: 'ભારે (કાળી કે ચીકણી)', medium: 'મધ્યમ ગોરાડુ', light: 'હલકી (રેતાળ)', organic: 'સેન્દ્રિય' },
    texAll: 'દરેક પ્રકારની',
    texJoin: ' કે ',
    drain: { well: 'પાણી ભરાવું ન જોઈએ.', poorly: 'ભરાયેલું પાણી પણ સહન કરે છે.', excessive: 'હલકી, ઝડપથી સુકાતી જમીન પણ ચાલે.' },
    salt: 'ખારી જમીન પણ સહન કરે છે.',
    perennial: (n, c, d, v) => `${n}, ${c} વર્ષો સુધી ચાલતો પાક છે. ${d} જિલ્લાનું તાપમાન એના માટે ${v}.`,
    pv: ['માફક છે', 'ચાલી જાય એવું છે, પણ સૌથી સારું નથી', 'માફક નથી'],
    plant: 'રોપા વાવવાનો મહિનો તમારી નર્સરી કે KVK પાસેથી પાકો કરો.',
    lowRain: (mm, need) => `અહીં વર્ષે આશરે ${mm} mm વરસાદ પડે છે, જ્યારે એને ${need} mm થી વધુ ગમે છે; પિયત વગર અઘરું છે.`,
  },
};
const band = (s) => (s >= 0.8 ? 0 : s >= 0.4 ? 1 : 2);
const fmtNum = (x) => (Number.isInteger(x) ? x : Math.round(x * 10) / 10);

/** Display name of a crop in a language ('hi' Roman Hindi, 'gu' Gujarati, else English). */
export const seedName = (key, lang) => SEEDS[key]?.names[lang] ?? SEEDS[key]?.names.en ?? key;

/**
 * The spoken answer to a crop question: when to sow ("when"), sowing now ("now"), days to harvest ("duration"),
 * temperature, water (rain), soil, or a short overview ("general"). `n` is how the farmer is addressed.
 */
export function seedAnswer({ key, subtype = 'general', place, date, lang = 'hi', n }) {
  const c = SEEDS[key];
  const S = SAY[lang] ?? SAY.en;
  const M = MONTHS[lang] ?? MONTHS.en;
  const clim = climateFor(place);
  if (!c || !clim) return null;
  const crop = seedName(key, lang);
  const d = clim.district;
  const s = suitability(key, clim);
  const month = Number(String(date).slice(5, 7)) - 1;
  const [oLo, oHi] = c.tempOptC.map(fmtNum), [tLo, tHi] = c.tempAbsC.map(fmtNum);
  const sources = ['FAO ECOCROP crop database (crop needs)', 'IMD district normals 1991-2020 (rain 0.25°, temperature 1°)'];
  const ranges = (runs) => runs.map(([a, b]) => S.range(M[a], M[b])).join(S.and);
  // Months whose own average temperature sits in the crop's best range.
  const good = clim.tmax.map((x, i) => (x + clim.tmin[i]) / 2).map((t) => (t >= c.tempOptC[0] && t <= c.tempOptC[1] ? 1 : 0));
  const tempLine = good.every(Boolean) ? S.tempAll(d, oLo, oHi) : !good.some(Boolean) ? S.tempNone(d, oLo, oHi) : S.tempSome(d, ranges(windows(good, 1)), oLo, oHi);
  const reason = (w, withTemp = true) => {
    const out = [];
    if (w.temp && withTemp) out.push(w.temp.kind === 'frost' ? S.frost(M[w.temp.month], fmtNum(w.temp.tmin)) : S[w.temp.kind](M[w.temp.month], fmtNum(w.temp.tavg), crop, w.temp.kind === 'cold' ? oLo : oHi));
    if (w.rain?.kind === 'dry' && c.rainAbsMm[0] != null && w.rain.mm < c.rainAbsMm[0]) out.push(S.dry(s.months, w.rain.mm));
    if (w.rain?.kind === 'wet' && c.rainAbsMm[1] != null && w.rain.mm > c.rainAbsMm[1]) out.push(S.wet(w.rain.mm));
    return out;
  };
  const annualRain = Math.round(clim.rainMm.reduce((a, b) => a + b, 0));

  let parts;
  if (c.lifespan === 'perennial' && ['when', 'now', 'general'].includes(subtype)) {
    const b = band(s.irrigated[0]);
    parts = [S.perennial(n, crop, d, S.pv[b]), ...(b > 0 && s.why[0].temp ? reason({ temp: s.why[0].temp }) : []),
      ...(c.rainOptMm[0] != null && annualRain < c.rainOptMm[0] ? [S.lowRain(annualRain, c.rainOptMm[0])] : []), S.plant];
  } else if (subtype === 'now') {
    const b = band(s.irrigated[month]);
    const better = windows(s.irrigated, 0.8);
    // Temperature alone can't tell the season in a warm district (kharif crops grow in December too): a kharif or
    // rabi crop asked about outside its sowing months hears its season as well.
    const season = SEASON[key];
    const offSeason = season && !SOW_MONTHS[season].includes(month);
    parts = [S.now(n, d, M[month], crop, S.v[b]), ...reason(s.why[month], b > 0), ...(offSeason ? [S[season](crop), S.offNow(M[month])] : []),
      ...(b > 0 ? [better.length ? S.better(ranges(better)) : S.hard] : [])];
    if (offSeason) sources.push(SEASON_SOURCE);
  } else if (subtype === 'duration') {
    parts = [c.lifespan === 'perennial' ? S.perennialDays(n, crop) : NO_CYCLE.has(key) || !c.cycleDays ? S.noDays(n, crop) : S.days(n, crop, ...c.cycleDays)];
  } else if (subtype === 'temperature') {
    parts = [S.temp(n, crop, oLo, oHi, tLo, tHi), ...(c.killTempC != null ? [S.kill(fmtNum(c.killTempC))] : []), tempLine];
  } else if (subtype === 'water' && c.rainOptMm[0] != null) {
    // The crop's rain range is per year; for a seasonal crop, set it against the rain its season brings if sown now.
    const [lo, hi] = c.rainOptMm, [aLo, aHi] = c.rainAbsMm;
    const cmp = (mm) => S.cmp[mm < (aLo ?? lo) ? 0 : mm > (aHi ?? hi) ? 1 : 2];
    const mm = Math.round(Array.from({ length: s.months }, (_, k) => clim.rainMm[(month + k) % 12]).reduce((a, b) => a + b, 0));
    parts = [S.water(n, crop, lo, hi), c.lifespan === 'perennial' ? S.year(d, annualRain, cmp(annualRain)) : S.season(M[month], s.months, mm, cmp(mm))];
  } else if (subtype === 'soil') {
    const tex = c.soilTexture.filter((t) => S.tex[t]);
    const texText = ['heavy', 'medium', 'light'].every((t) => tex.includes(t)) || !tex.length ? S.texAll : tex.map((t) => S.tex[t]).join(S.texJoin);
    const dr = ['well', 'poorly', 'excessive'].find((x) => c.soilDrainage?.startsWith(x));
    const [a, b] = c.phOpt;
    parts = [S.soil(n, crop, texText), ...(a != null && b != null ? [S.ph(fmtNum(a), fmtNum(b))] : []), ...(dr ? [S.drain[dr]] : []),
      ...(/^(high|medium)/.test(c.salinity ?? '') ? [S.salt] : [])];
  } else {
    // "when" and "general": the season (official where there is one), the district's good months, and sowing now.
    const season = SEASON[key];
    const b = band(s.irrigated[month]);
    const w = s.why[month].rain;
    const irrigate = w?.kind === 'dry' && c.rainAbsMm[0] != null && w.mm < c.rainAbsMm[0];
    const off = season && !SOW_MONTHS[season].includes(month);
    parts = [season ? `${n}, ${S[season](crop)}` : `${n},`, tempLine, off ? S.offNow(M[month]) : S.nowShort(M[month], S.v[b] + (irrigate ? S.irrig : ''))];
    if (subtype === 'general' && c.cycleDays && !NO_CYCLE.has(key)) parts.push(S.daysShort(...c.cycleDays));
    if (season) sources.push(SEASON_SOURCE);
  }
  // Each part is a sentence: start it with a capital ("bajra kharif ki fasal hai" mid-answer reads "Bajra ...").
  const text = parts.map((p, i) => (i ? p.charAt(0).toUpperCase() + p.slice(1) : p)).join(' ').replace(/\s+/g, ' ').trim();
  return { text, sources };
}

// ---------- which crops suit a month here ----------
// Listed most-grown first, so on a tie the familiar crops come first.
const GROUPS = {
  field: ['wheat', 'rice', 'cotton', 'groundnut', 'soybean', 'bajra', 'maize', 'jowar', 'chana', 'tur', 'moong', 'urad', 'mustard', 'til', 'castor',
    'masoor', 'matar', 'ragi', 'barley', 'jeera', 'dhaniya', 'saunf', 'methi', 'ajwain', 'sunflower', 'alsi', 'safflower', 'guar', 'moth', 'kulthi', 'sugarcane'],
  veg: ['tamatar', 'pyaz', 'aloo', 'bhindi', 'baingan', 'chilli', 'phoolgobhi', 'pattagobhi', 'lauki', 'karela', 'kheera', 'matar', 'gajar', 'mooli', 'palak',
    'methi', 'dhaniya', 'lahsun', 'turai', 'gilki', 'kaddu', 'guar', 'lobia', 'sem', 'chukandar', 'shalgam', 'kharbooja', 'shakarkand', 'adrak', 'chaulai'],
  fruit: ['mango', 'kela', 'papita', 'amrud', 'anar', 'nimbu', 'chikoo', 'nariyal', 'ber', 'amla', 'sitaphal', 'angoor', 'santra', 'khajoor', 'kaju', 'kathal', 'imli', 'sahjan'],
};
const SUGGEST_SAY = {
  hi: { kind: { field: 'bone layak fasalein', veg: 'lagane layak sabziyan', fruit: 'lagane layak phal' },
    list: (n, d, m, k, l, field) => `${n}, ${d} zile ke ${field ? 'mausam aur fasal ke season' : 'taapmaan'} ke hisaab se ${m} mein ${k}: ${l}.`,
    fruitList: (n, d, k, l) => `${n}, ${d} zile ke taapmaan aur baarish ke hisaab se ${k}: ${l}.`,
    none: (n, d, m) => `${n}, ${d} zile mein ${m} ka mausam aam fasalon ke liye theek nahi baithta.`,
    noneField: (n, m) => `${n}, ${m} mein boi jaane wali khet ki fasalon ka season record mere paas nahi hai; mere paas kharif aur rabi ka hai. Sabziyon ke baare mein poochiye, ya Kisan Call Centre ${KCC} par.`,
    dry: 'In mahinon mein baarish kam hoti hai, isliye sinchai chahiye.', kvk: 'Kism aur beej ke liye KVK se poochiye.' },
  en: { kind: { field: 'crops to sow', veg: 'vegetables to plant', fruit: 'fruit trees to plant' },
    list: (n, d, m, k, l, field) => `${n}, going by ${d} district's ${field ? 'climate and crop seasons' : 'temperatures'}, ${k} in ${m}: ${l}.`,
    fruitList: (n, d, k, l) => `${n}, going by ${d} district's temperature and rain, ${k}: ${l}.`,
    none: (n, d, m) => `${n}, in ${d} district the ${m} climate does not suit the common crops.`,
    noneField: (n, m) => `${n}, I have no season record for field crops sown in ${m}; I have kharif and rabi. Ask me about vegetables, or call the Kisan Call Centre on ${KCC}.`,
    dry: 'Little rain falls in these months, so they will need irrigation.', kvk: 'Ask your KVK for the right variety and seed.' },
  gu: { kind: { field: 'વાવી શકાય એવા પાક', veg: 'વાવી શકાય એવાં શાકભાજી', fruit: 'રોપી શકાય એવાં ફળ' },
    list: (n, d, m, k, l, field) => `${n}, ${d} જિલ્લાના ${field ? 'હવામાન અને પાકની ઋતુ' : 'તાપમાન'} પ્રમાણે ${m}માં ${k}: ${l}.`,
    fruitList: (n, d, k, l) => `${n}, ${d} જિલ્લાના તાપમાન અને વરસાદ પ્રમાણે ${k}: ${l}.`,
    none: (n, d, m) => `${n}, ${d} જિલ્લામાં ${m}નું હવામાન સામાન્ય પાકોને માફક નથી.`,
    noneField: (n, m) => `${n}, ${m}માં વવાતા ખેતીના પાકોની ઋતુનો રેકોર્ડ મારી પાસે નથી; ખરીફ અને રવીનો છે. શાકભાજી વિશે પૂછો, અથવા કિસાન કૉલ સેન્ટર ${KCC} પર.`,
    dry: 'આ મહિનાઓમાં વરસાદ ઓછો પડે છે, એટલે પિયત જોઈશે.', kvk: 'જાત અને બિયારણ માટે KVK ને પૂછો.' },
};
/**
 * The crops of a group (field crops, vegetables, fruit trees) whose whole season suits sowing in `month` (0-11;
 * default the date's month) in the district, by temperature; kharif and rabi crops only in their own sowing months.
 */
export function seedSuggest({ place, date, month = null, group = 'field', lang = 'hi', n }) {
  const S = SUGGEST_SAY[lang] ?? SUGGEST_SAY.en;
  const M = MONTHS[lang] ?? MONTHS.en;
  const clim = climateFor(place);
  if (!clim) return null;
  const m = month ?? Number(String(date).slice(5, 7)) - 1;
  const keys = GROUPS[group] ?? GROUPS.field;
  // Field crops need a known season: temperature alone would offer castor in December. Vegetables and fruit trees
  // have none on record, so for them the answer says it goes by temperature.
  const mmdd = `${String(m + 1).padStart(2, '0')}-15`;
  const amreliWindow = (key) => clim.district === 'Amreli' && CROPS[key]?.sowWindow
    && CROPS[key].sowWindow.from.slice(0, 2) <= mmdd.slice(0, 2) && mmdd.slice(0, 2) <= CROPS[key].sowWindow.to.slice(0, 2);
  const picks = keys.map((key, i) => ({ key, i, s: suitability(key, clim) }))
    .filter(({ key, s }) => s && (group !== 'field' || amreliWindow(key) || (SEASON[key] && SOW_MONTHS[SEASON[key]].includes(m))))
    .map((x) => ({ ...x, score: amreliWindow(x.key) ? 1 : group === 'fruit' ? Math.min(x.s.irrigated[0], x.s.rainfed[0] + 0.5) : x.s.irrigated[m] }))
    .filter((x) => x.score >= (group === 'field' ? 0.4 : 0.8))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 6);
  const sources = ['FAO ECOCROP crop database (crop needs)', 'IMD district normals 1991-2020 (rain 0.25°, temperature 1°)', SEASON_SOURCE];
  if (!picks.length) return { text: group === 'field' ? S.noneField(n, M[m]) : S.none(n, clim.district, M[m]), sources };
  const names = picks.map((p) => seedName(p.key, lang)).join(', ');
  const rain3 = [0, 1, 2].reduce((a, k) => a + clim.rainMm[(m + k) % 12], 0);
  const parts = [group === 'fruit' ? S.fruitList(n, clim.district, S.kind.fruit, names) : S.list(n, clim.district, M[m], S.kind[group] ?? S.kind.field, names, group === 'field'),
    ...(group !== 'fruit' && rain3 < 100 ? [S.dry] : []), S.kvk];
  return { text: parts.join(' '), sources };
}

// ---------- the whole pack for one district, for the Data desk's Crops view ----------
const GROUP_OF = Object.fromEntries(Object.entries(GROUPS).flatMap(([g, keys]) => keys.map((k) => [k, g])));
const calendarMemo = new Map();
/**
 * Every crop's sowing fit by month in the district of `place` (by name, else the nearest): `irrigated[m]` is how
 * well the temperature over the season suits sowing in month m (0-1), `rainfed[m]` also needs the season's rain.
 */
export function cropCalendar(place) {
  const clim = climateFor(place);
  if (!clim) return null;
  if (calendarMemo.has(clim.district)) return calendarMemo.get(clim.district);
  const r1 = (x) => Math.round(x * 10) / 10;
  const out = {
    district: clim.district,
    rainMm: clim.rainMm, tmaxC: clim.tmax, tminC: clim.tmin, tavgC: clim.tmax.map((x, i) => r1((x + clim.tmin[i]) / 2)),
    sowMonths: SOW_MONTHS,
    sources: { crops: SEEDS_SOURCE, model: SEEDS_MODEL, seasons: SEASON_SOURCE, climate: 'IMD district normals 1991-2020 (rain 0.25°, temperature 1°)' },
    crops: Object.entries(SEEDS).map(([key, c]) => {
      const s = suitability(key, clim);
      // Groundnut, cumin and wheat have sowing windows from Gujarat sources (data/crops.json) for Amreli. FAO's
      // global range calls Amreli too warm for wheat; the local window is what farmers there actually follow.
      const w = clim.district === 'Amreli' ? CROPS[key]?.sowWindow : null;
      const localWindow = w ? { from: w.from, to: w.to, months: Array.from({ length: Number(w.to.slice(0, 2)) - Number(w.from.slice(0, 2)) + 1 }, (_, i) => Number(w.from.slice(0, 2)) - 1 + i),
        source: CROPS[key].rules?.[0]?.source ?? 'data/crops.json' } : null;
      return { key, names: c.names, group: GROUP_OF[key] ?? 'other', season: SEASON[key] ?? null, lifespan: c.lifespan, months: s.months,
        irrigated: s.irrigated, rainfed: s.rainfed, cycleDays: NO_CYCLE.has(key) ? null : c.cycleDays,
        tempOptC: c.tempOptC, tempAbsC: c.tempAbsC, rainOptMm: c.rainOptMm, ...(localWindow ? { localWindow } : {}) };
    }),
  };
  calendarMemo.set(clim.district, out);
  return out;
}
