// Thousands of things a farmer might say, each with what MEGHNAAD should make of it. Built from templates
// x phrasings x openers x endings x spellings, in Hinglish, Devanagari Hindi, Roman and script Gujarati and
// English. Used by stress-ask.mjs; deterministic, so a failure can be found again.

// ---------- pieces ----------
const CROPS = {
  groundnut: { hi: ['moongfali', 'mungfali', 'moongphali'], gu: ['magfali', 'singdana'], en: ['groundnut', 'peanut'], dev: ['मूंगफली', 'मूँगफली'], guj: ['મગફળી'] },
  jeera: { hi: ['jeera', 'jira'], gu: ['jiru'], en: ['cumin'], dev: ['जीरा'], guj: ['જીરું'] },
  wheat: { hi: ['gehun', 'gehu'], gu: ['ghau'], en: ['wheat'], dev: ['गेहूं', 'गेहूँ'], guj: ['ઘઉં'] },
};
const OTHER = { hi: ['kapas', 'bajra', 'soyabean', 'chana', 'makka', 'til', 'arhar', 'dhaan'], en: ['cotton', 'rice', 'maize'], dev: ['कपास', 'बाजरा', 'सोयाबीन', 'चना'], guj: ['કપાસ', 'બાજરી', 'તલ', 'ચણા'] };
const PLACES = { hi: ['Rajkot', 'Junagadh', 'Bhavnagar', 'Pune', 'Jaipur', 'Indore', 'Una', 'Lathi'], dev: ['राजकोट', 'जूनागढ़', 'पुणे', 'जयपुर'], guj: ['રાજકોટ', 'જૂનાગઢ', 'ભાવનગર'] };

const OPEN = {
  hi: ['', 'namaste, ', 'bhai ', 'suno ', 'sir ', 'Ramesh bol raha hoon, ', 'haan ji ', 'meghnaad bhai, ', 'ek baat batao, '],
  gu: ['', 'kem cho, ', 'bhai ', 'saheb ', 'jai shri krishna, '],
  en: ['', 'hello, ', 'sir, ', 'please tell me, '],
  dev: ['', 'नमस्ते, ', 'भाई ', 'सुनो ', 'राम राम, '],
  guj: ['', 'નમસ્તે, ', 'ભાઈ ', 'જય શ્રી કૃષ્ણ, '],
};
const CLOSE = {
  hi: ['', '?', ' na?', ' bhai', ' batao', ' ji'],
  gu: ['', '?', ' bhai', ' kaho'],
  en: ['', '?', ' please'],
  dev: ['', '?', ' भाई', ' बताओ'],
  guj: ['', '?', ' ભાઈ', ' કહો'],
};
const LANG = { hi: 'hi-IN', gu: 'gu-IN', en: 'en-IN', dev: 'hi-IN', guj: 'gu-IN' };

// ---------- templates: [family, text with {slots}, expected, parse?] ----------
const T = [];
const add = (fam, text, expect, parse) => T.push({ fam, text, expect, parse });

// Rain that fell, with what the parser must read.
const DUR = { hi: [['aadha ghanta', 30], ['ek ghanta', 60], ['dedh ghanta', 90], ['do ghante', 120], ['teen ghante', 180], ['2 ghante', 120], ['30 minute', 30], ['das minute', 10], ['poori raat', 360], ['raat bhar', 360]],
  gu: [['adho kalak', 30], ['ek kalak', 60], ['be kalak', 120], ['dodh kalak', 90]], en: [['half an hour', 30], ['an hour', 60], ['two hours', 120], ['all night', 360]],
  dev: [['आधा घंटा', 30], ['एक घंटा', 60], ['दो घंटे', 120], ['तीन घंटे', 180]], guj: [['અડધો કલાક', 30], ['એક કલાક', 60], ['બે કલાક', 120]] };
const INT = { hi: [['halki', 'light'], ['tez', 'heavy'], ['moosladhaar', 'downpour'], ['zordar', 'heavy'], ['rimjhim', 'light'], ['bahut tez', 'downpour']],
  gu: [['dhimo', 'light'], ['jordar', 'heavy'], ['dhodhmar', 'downpour']], en: [['light', 'light'], ['heavy', 'heavy'], ['very heavy', 'downpour']],
  dev: [['हल्की', 'light'], ['तेज़', 'heavy'], ['मूसलाधार', 'downpour']], guj: [['હળવો', 'light'], ['જોરદાર', 'heavy'], ['ધોધમાર', 'downpour']] };
const RAIN_FORMS = {
  hi: ['{d} {i} baarish hui', 'kal {d} {i} baarish hui', '{i} baarish hui {d} tak', 'aaj subah {d} {i} barsaat hui', 'yahan {d} {i} barish padi', '{d} se {i} baarish ho rahi hai', '{d} {i} baarish hui, khet mein paani bhar gaya', 'kal raat {d} {i} baarish hui, mitti ek bitta geeli'],
  gu: ['{d} {i} varsad padyo', 'kale {d} {i} varsad padyo', 'aaje {d} {i} varsad aavyo'],
  en: ['it rained {i} for {d}', 'we had {i} rain for {d}', '{i} rain for {d} last night'],
  dev: ['{d} {i} बारिश हुई', 'कल {d} {i} बारिश हुई', '{d} {i} बारिश हुई, खेत में पानी भर गया'],
  guj: ['{d} {i} વરસાદ પડ્યો', 'કાલે {d} {i} વરસાદ પડ્યો'],
};
for (const [fam, forms] of Object.entries(RAIN_FORMS)) {
  for (const f of forms) for (const [d, min] of DUR[fam]) for (const [i, key] of INT[fam]) {
    add(fam, f.replace('{d}', d).replace('{i}', i), { intent: 'rain_report' }, { durationMin: min, intensity: key });
  }
}
for (const [fam, forms] of Object.entries({
  hi: ['{n} mm baarish hui', 'kal {n} mm barsaat hui', '{n} inch baarish hui', 'yahan {n} inch paani gira'],
  gu: ['{n} inch varsad padyo', 'kale {n} inch varsad'],
  en: ['we got {n} mm of rain', '{n} inches of rain fell'],
  dev: ['{n} मिमी बारिश हुई', '{n} इंच बारिश हुई'],
  guj: ['{n} ઇંચ વરસાદ પડ્યો'],
})) for (const f of forms) for (const n of [1, 2, 3, 5, 25, 40, 80]) {
  const inch = /inch|इंच|ઇંચ/.test(f);
  add(fam, f.replace('{n}', n), { intent: 'rain_report' }, { rainMm: inch ? Math.round(n * 25.4 * 10) / 10 : n });
}
for (const s of ['khet mein paani bhar gaya', 'khet bhar gaya', 'ghutne tak paani hai khet mein', 'mitti ek bitta geeli hai', 'baarish hui thi', 'kal baarish hui', 'raat ko baarish hui']) add('hi', s, { intent: 'rain_report' });
for (const s of ['खेत में पानी भर गया', 'कल बारिश हुई थी']) add('dev', s, { intent: 'rain_report' });
for (const s of ['ખેતરમાં પાણી ભરાયું', 'કાલે વરસાદ પડ્યો']) add('guj', s, { intent: 'rain_report' });
for (const s of ['khetar ma pani bharayu', 'kale varsad padyo']) add('gu', s, { intent: 'rain_report' });

// Decisions.
const ACT = {
  sow: { hi: ['kya main {c} bo doon', '{c} kab boun', '{c} ki buvai kar doon', 'abhi {c} bona theek rahega', '{c} boun ya rukun', 'kya {c} ki bovni karun'],
    gu: ['{c} vavu', '{c} ni vavni kyare karu', 'have {c} vavi shakay'], en: ['should i sow {c}', 'when should i sow {c}', 'is it a good time to sow {c}'],
    dev: ['क्या मैं {c} बो दूँ', '{c} की बुवाई कब करूँ', '{c} बोऊँ'], guj: ['{c} વાવું', '{c}ની વાવણી ક્યારે કરું'] },
  irrigate: { hi: ['{c} mein paani doon', '{c} mein sinchai karun', 'kya {c} ko paani dena chahiye', '{c} ki sinchai kab karun'],
    gu: ['{c} ma piyat karu', '{c} ne pani aapu'], en: ['should i irrigate {c}', 'should i water the {c}'],
    dev: ['{c} में सिंचाई करूँ', '{c} में पानी दूँ'], guj: ['{c}માં પિયત કરું', '{c}ને પાણી આપું'] },
  spray: { hi: ['{c} mein dawa chhidkun', '{c} par spray karun', 'kya aaj {c} mein chhidkav karun'],
    gu: ['{c} ma dava chhantu', '{c} ma spray karu'], en: ['can i spray the {c} today', 'should i spray {c}'],
    dev: ['{c} में छिड़काव करूँ', '{c} में दवा डालूँ'], guj: ['{c}માં છંટકાવ કરું', '{c}માં દવા છાંટું'] },
  harvest: { hi: ['{c} kab kaatun', '{c} ki katai kar loon', 'kya {c} kaat loon'], gu: ['{c} ni lanni kyare karu'], en: ['when should i harvest {c}', 'should i harvest the {c} now'],
    dev: ['{c} की कटाई कब करूँ', '{c} काट लूँ'], guj: ['{c}ની લણણી ક્યારે કરું'] },
};
for (const [q, fams] of Object.entries(ACT)) for (const [fam, forms] of Object.entries(fams)) for (const f of forms) {
  for (const [crop, names] of Object.entries(CROPS)) for (const c of names[fam] ?? []) add(fam, f.replace('{c}', c), { intent: 'decision', question: q, crop });
  // Sowing another crop is answered from its climate needs (when to sow, or sowing now); its care goes to the helpline.
  const other = q === 'sow' ? { intent: 'crop_info', subtype: /\b(?:kab|kyare|when)\b|कब|ક્યારે/u.test(f) ? 'when' : 'now' } : { intent: 'handoff', subtype: 'crop' };
  for (const c of OTHER[fam] ?? OTHER.hi.slice(0, 3)) add(fam, f.replace('{c}', c), other);
}
for (const s of ['pala padega kya', 'pale se fasal kaise bachaun', 'kya raat ko pala padega', 'frost aayega kya']) add('hi', s, { intent: 'decision', question: 'frost' });
for (const s of ['पाला पड़ेगा क्या', 'पाले से कैसे बचाऊँ']) add('dev', s, { intent: 'decision', question: 'frost' });
for (const s of ['ab kya karun', 'kya karna chahiye', 'mujhe kya karna chahiye', 'ab main kya karun']) add('hi', s, { intent: 'decision', question: null });
for (const s of ['what should i do', 'what should i do now']) add('en', s, { intent: 'decision', question: null });
for (const s of ['अब क्या करूँ', 'मुझे क्या करना चाहिए']) add('dev', s, { intent: 'decision', question: null });
for (const s of ['હવે શું કરું', 'મારે શું કરવું જોઈએ']) add('guj', s, { intent: 'decision', question: null });

// Weather to come.
const FC = {
  rain: { hi: [['kal baarish hogi', 'tomorrow'], ['aaj baarish aayegi', 'today'], ['parso baarish hogi kya', 'dayAfter'], ['agle hafte baarish hogi', 'week'], ['baarish kab aayegi', 'week'], ['kya aaj paani girega', 'today'], ['kal barsaat hogi kya', 'tomorrow'], ['is hafte baarish hogi', 'week']],
    gu: [['kale varsad aavshe', 'tomorrow'], ['aaje varsad padshe', 'today'], ['varsad kyare aavshe', 'week']], en: [['will it rain tomorrow', 'tomorrow'], ['will it rain today', 'today'], ['is rain expected this week', 'week'], ['when will it rain', 'week']],
    dev: [['कल बारिश होगी', 'tomorrow'], ['आज बारिश आएगी क्या', 'today'], ['बारिश कब होगी', 'week'], ['परसों बारिश होगी', 'dayAfter']], guj: [['કાલે વરસાદ આવશે', 'tomorrow'], ['આજે વરસાદ પડશે', 'today'], ['વરસાદ ક્યારે આવશે', 'week']] },
  general: { hi: [['mausam kaisa hai', 'today'], ['aaj mausam kaisa rahega', 'today'], ['kal mausam kaisa rahega', 'tomorrow'], ['kal ka mausam batao', 'tomorrow']], en: [['how is the weather today', 'today'], ['what is the weather tomorrow', 'tomorrow']],
    dev: [['मौसम कैसा है', 'today'], ['कल मौसम कैसा रहेगा', 'tomorrow']], guj: [['હવામાન કેવું છે', 'today'], ['કાલે હવામાન કેવું રહેશે', 'tomorrow']], gu: [['aaje mausam kevu che', 'today']] },
  wind: { hi: [['kal hawa tez chalegi', 'tomorrow'], ['aaj hawa kaisi rahegi', 'today']], en: [['will it be windy tomorrow', 'tomorrow']], dev: [['कल हवा कैसी रहेगी', 'tomorrow']], guj: [['કાલે પવન કેવો રહેશે', 'tomorrow']] },
  temp: { hi: [['kal garmi kitni hogi', 'tomorrow'], ['raat ko thand padegi', 'tomorrow'], ['aaj kitni garmi rahegi', 'today']], en: [['what will the temperature be tomorrow', 'tomorrow']], dev: [['कल ठंड पड़ेगी', 'tomorrow']], guj: [['કાલે ઠંડી પડશે', 'tomorrow']] },
  onset: { hi: [['monsoon kab aayega', null], ['is baar monsoon kab shuru hoga', null]], en: [['when will the monsoon come', null]], dev: [['मानसून कब आएगा', null]], guj: [['ચોમાસું ક્યારે આવશે', null]], gu: [['chomasu kyare aavshe', null]] },
};
for (const [sub, fams] of Object.entries(FC)) for (const [fam, pairs] of Object.entries(fams)) for (const [s, when] of pairs) {
  add(fam, s, { intent: 'forecast', subtype: sub, ...(when ? { when } : {}) });
}
for (const p of PLACES.hi) { add('hi', `${p} mein kal baarish hogi`, { intent: 'forecast', subtype: 'rain', when: 'tomorrow', place: p }); add('hi', `kal ${p} me baarish hogi kya`, { intent: 'forecast', place: p }); }
for (const p of PLACES.dev) add('dev', `${p} में कल बारिश होगी`, { intent: 'forecast', subtype: 'rain', when: 'tomorrow', place: p });
for (const p of PLACES.guj) add('guj', `${p}માં કાલે વરસાદ આવશે`, { intent: 'forecast', subtype: 'rain', when: 'tomorrow', place: p });

// Rain that already fell, as a question.
for (const [s, when, fam] of [['kal kitni baarish hui', 'yesterday', 'hi'], ['pichhle hafte kitni baarish hui', 'week', 'hi'], ['is saal kitni baarish hui', 'season', 'hi'], ['aaj kitni baarish hui', 'today', 'hi'],
  ['kitni baarish hui yahan', 'yesterday', 'hi'], ['how much rain fell yesterday', 'yesterday', 'en'], ['how much did it rain this week', 'week', 'en'],
  ['कल कितनी बारिश हुई', 'yesterday', 'dev'], ['इस साल कितनी बारिश हुई', 'season', 'dev'], ['ગઈકાલે કેટલો વરસાદ પડ્યો', 'yesterday', 'guj'], ['આ વર્ષે કેટલો વરસાદ પડ્યો', 'season', 'guj']]) {
  add(fam, s, { intent: 'past_rain', when });
}

// No rain.
for (const [s, fam] of [['baarish nahi hui', 'hi'], ['abhi tak baarish nahi aayi', 'hi'], ['bilkul baarish nahi hui', 'hi'], ['sookha pad raha hai', 'hi'], ['is baar baarish nahi hui', 'hi'], ['mitti sookhi hai', 'hi'],
  ['no rain yet', 'en'], ["it hasn't rained", 'en'], ['बारिश नहीं हुई', 'dev'], ['अभी तक बारिश नहीं आई', 'dev'], ['વરસાદ નથી પડ્યો', 'guj'], ['હજી વરસાદ નથી આવ્યો', 'guj'], ['varsad nathi padyo', 'gu']]) {
  add(fam, s, { intent: 'no_rain' });
}

// Damage and trouble.
const EV = {
  hail: [['ole gire', 'hi'], ['kal raat ole pade', 'hi'], ['khet mein ole gire', 'hi'], ['oley pade bahut', 'hi'], ['hail fell on my field', 'en'], ['ओले गिरे', 'dev'], ['खेत में ओले पड़े', 'dev'], ['ખેતરમાં કરા પડ્યા', 'guj'], ['કરા પડ્યા', 'guj']],
  flood: [['baadh aa gayi', 'hi'], ['khet mein baadh aa gayi', 'hi'], ['fasal paani mein beh gayi', 'hi'], ['flood in my field', 'en'], ['बाढ़ आ गई', 'dev'], ['પૂર આવ્યું', 'guj']],
  storm: [['aandhi aayi', 'hi'], ['toofan aaya tha', 'hi'], ['kal raat tez aandhi chali', 'hi'], ['a storm hit last night', 'en'], ['आंधी आई', 'dev'], ['વાવાઝોડું આવ્યું', 'guj']],
  lightning: [['bijli giri', 'hi'], ['khet mein bijli gir gayi', 'hi'], ['lightning struck my farm', 'en'], ['बिजली गिरी', 'dev'], ['વીજળી પડી', 'guj']],
  pest: [['keede lag gaye', 'hi'], ['kapas mein safed makhi aa gayi', 'hi'], ['illi lagi hai', 'hi'], ['fasal mein keeda hai', 'hi'], ['pests in my crop', 'en'], ['कीड़े लग गए', 'dev'], ['જીવાત પડી છે', 'guj'], ['ઈયળ આવી છે', 'guj']],
  disease: [['patte peele ho gaye', 'hi'], ['fasal mein rog laga hai', 'hi'], ['jhulsa rog aa gaya', 'hi'], ['leaves are turning yellow', 'en'], ['पत्ते पीले हो गए', 'dev'], ['પાન પીળા પડી ગયા', 'guj']],
  lodging: [['fasal gir gayi', 'hi'], ['paudhe gir gaye', 'hi'], ['फसल गिर गई', 'dev']],
  wilting: [['fasal sookh rahi hai', 'hi'], ['paudhe murjha rahe hain', 'hi'], ['the crop is drying up', 'en'], ['फसल सूख रही है', 'dev'], ['પાક સુકાય છે', 'guj']],
};
for (const [sub, list] of Object.entries(EV)) for (const [s, fam] of list) add(fam, s, { intent: 'event', subtype: sub });

// Questions for the helplines.
const HO = {
  chemical: [['kaunsi dawa daalun', 'hi'], ['kitni dawa daalun', 'hi'], ['keede ke liye kaunsi dawa', 'hi'], ['which pesticide should i use', 'en'], ['कौन सी दवा डालूँ', 'dev'], ['કઈ દવા છાંટું', 'guj']],
  fertiliser: [['khaad kab daalun', 'hi'], ['urea kitna daalun', 'hi'], ['DAP kab dena hai', 'hi'], ['which fertilizer is best', 'en'], ['खाद कब डालूँ', 'dev'], ['ખાતર ક્યારે નાખું', 'guj']],
  money: [['mandi bhav kya hai', 'hi'], ['moongfali ka rate kya chal raha hai', 'hi'], ['loan kaise milega', 'hi'], ['yojana ke paise kab aayenge', 'hi'], ['what is the price of cotton', 'en'], ['मंडी भाव क्या है', 'dev'], ['આજે ભાવ શું છે', 'guj']],
  insurance: [['fasal bima kaise karaun', 'hi'], ['bima claim kaise karun', 'hi'], ['how do i get crop insurance', 'en'], ['फसल बीमा कैसे मिलेगा', 'dev'], ['પાક વીમો કેવી રીતે મળે', 'guj']],
};
for (const [sub, list] of Object.entries(HO)) for (const [s, fam] of list) add(fam, s, { intent: 'handoff', subtype: sub });

// Talk about the conversation itself.
for (const [s, fam] of [['tum kaun ho', 'hi'], ['aap kya kar sakte ho', 'hi'], ['megh sabha kya hai', 'hi'], ['meghnaad kya hai', 'hi'], ['who are you', 'en'], ['what can you do', 'en'], ['तुम कौन हो', 'dev'], ['मेघ सभा क्या है', 'dev'], ['મેઘનાદ શું છે', 'guj'], ['તમે કોણ છો', 'guj']]) add(fam, s, { intent: 'about' });
for (const [s, fam] of [['namaste', 'hi'], ['ram ram', 'hi'], ['hello', 'en'], ['jai shri krishna', 'hi'], ['kem cho', 'gu'], ['नमस्ते', 'dev'], ['નમસ્તે', 'guj']]) T.push({ fam, text: s, expect: { intent: 'greet' }, bare: true });
for (const [s, fam] of [['haan', 'hi'], ['haan ji', 'hi'], ['ek sawaal hai', 'hi'], ['kuch poochna hai', 'hi'], ['हाँ', 'dev'], ['હા', 'guj'], ['yes', 'en']]) T.push({ fam, text: s, expect: { intent: 'prompt' }, bare: true });
for (const [s, fam] of [['nahi', 'hi'], ['bas', 'hi'], ['dhanyavaad', 'hi'], ['theek hai', 'hi'], ['ok', 'en'], ['shukriya', 'hi'], ['nahi bas', 'hi'], ['नहीं बस', 'dev'], ['આભાર', 'guj'], ['ના', 'guj'], ['no thanks', 'en']]) T.push({ fam, text: s, expect: { intent: 'done' }, bare: true });
for (const [s, fam] of [['galat hai', 'hi'], ['yeh galat hai', 'hi'], ['ye sahi nahi hai', 'hi'], ['aapka forecast galat hai', 'hi'], ['that is wrong', 'en'], ['गलत है', 'dev'], ['ખોટું છે', 'guj']]) T.push({ fam, text: s, expect: { intent: 'disagree' }, bare: true });

// Things the rules should leave to the LLM (or answer "I didn't understand").
for (const s of ['mera beta school jata hai', 'tractor kharab ho gaya', 'bijli ka bill bahut aaya']) T.push({ fam: 'hi', text: s, expect: { intent: 'unknown' }, bare: true });
T.push({ fam: 'hi', text: 'gaay doodh kam de rahi hai', expect: { intent: 'handoff', subtype: 'farm' }, bare: true });   // animal husbandry: Kisan Call Centre
for (const s of ['cricket match kab hai', 'mobile recharge kaise karun', 'shaadi kab hai', 'koi gaana sunao', 'ek kahani sunao']) T.push({ fam: 'hi', text: s, expect: { intent: 'off_topic' }, bare: true });

// ---------- expand ----------
/** All sentences: each template with every opener and ending of its family (bare ones as they are). */
export function corpus() {
  const out = [];
  for (const t of T) {
    const opens = t.bare ? [''] : OPEN[t.fam];
    const closes = t.bare ? ['', '?'] : CLOSE[t.fam];
    for (const o of opens) for (const c of closes) {
      const text = `${o}${t.text}${c}`.replace(/\s+\?/, '?');
      out.push({ text, lang: LANG[t.fam], fam: t.fam, expect: t.expect, parse: t.parse, template: t.text });
    }
  }
  return out;
}
