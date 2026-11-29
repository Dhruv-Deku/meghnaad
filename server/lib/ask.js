// Free speech in, one honest answer out. A farmer can say anything ("ole gire", "kal baarish hogi?",
// "kapas mein keeda", "khaad kab daalun?"), so every sentence is sorted first:
//   rain_report  rain that fell            -> the call carries on with the rain questions
//   decision     sow / irrigate / spray / frost / harvest for a crop we know -> the Megh Sabha decides
//   forecast     "will it rain / be windy / be cold?"   -> answered from the forecast, numbers from code
//   event        hail, storm, lightning, flood, insects, disease, fallen or drying crop -> saved on the
//                log, plus the right helpline (PMFBY 14447 within 72 h, Kisan Call Centre 1800-180-1551)
//   about        "Megh Sabha kya hai?", "tum kaun ho?", "kya kar sakte ho?": what MEGHNAAD is and can do
//   answer       anything else, only when an LLM key is set: answered from MEGHNAAD's own facts, and
//                rejected if it uses a number that is not in them or names a chemical, dose or price
//   off_topic    not about farming or weather at all (the LLM decides): said plainly, no helpline
//   handoff      chemicals, fertiliser, money, insurance, crops we don't cover, or no safe answer
// Word rules run first (no key needed, instant); the LLM is asked only when the rules can't tell.
import { normalise, parseReport } from '../parser/index.js';
import { farmer } from './data.js';
import { forecast, archivedForecast, todayIST } from './live.js';
import { askLLM, extractJson, llmEnabled } from './llm.js';
import { broadcast } from './events.js';
import { addDays } from './calendar.js';
import { CROPS, soilAt } from '../agents/context.js';
import { usualOnset } from '../agents/physics.js';

export const KCC = '1800-180-1551';       // Kisan Call Centre, toll free, 6 am - 10 pm (mkisan.gov.in)
export const PMFBY = '14447';             // Krishi Rakshak crop-insurance helpline; localised loss within 72 h

// ---------- word rules ----------
// Roman words are matched on whole tokens of the normalised sentence; native-script words are matched as
// word starts in the raw sentence (Hindi and Gujarati endings vary), both after Unicode normalisation.
const nat = (words) => new RegExp(`(?:^|[\\s,.;:!?।"'(])(?:${words.map((w) => w.normalize('NFC')).join('|')})`, 'u');
const rom = (src) => new RegExp(`\\b(?:${src})\\b`);
const rule = (roman, native = []) => ({ roman: rom(roman), native: native.length ? nat(native) : null });
const hit = (r, t, raw) => r.roman.test(t) || Boolean(r.native?.test(raw));

const R = {
  done: rule('nahi|nahin|nai|na|no|bas|nothing|kuch nahi|theek hai|thik hai|dhanyavaad|dhanyawad|shukriya|thanks|thank you|aabhar|bas itna|nathi|kai nahi|bye',
    ['नहीं', 'बस', 'धन्यवाद', 'शुक्रिया', 'ठीक है', 'ના', 'નથી', 'આભાર', 'બસ']),
  question: rule('kya|kyaa|kab|kaise|kitna|kitni|kitne|kaun|kaunsi|konsi|should|when|will|can|shall|what|how|karun|karoon|karu|doon|dun|boun|bou|boon|boyun|kyare|shu|su|kem|aavshe|thashe|padshe|hogi|hoga|aayegi|aaegi|aayega|padegi|rahegi|rahega',
    ['क्या', 'कब', 'कैसे', 'कितन', 'कौन', 'करूँ', 'करूं', 'बोऊ', 'होगी', 'होगा', 'आएगी', 'पड़ेगी', 'रहेगी', 'શું', 'ક્યારે', 'કેમ', 'આવશે', 'પડશે', 'કરું', 'વાવું', 'રહેશે']),
  past: rule('hui|hua|huyi|hue|padi|pada|pade|barsa|barsi|barse|aayi|aaya|gaya|gayi|gaye|thi|tha|padyo|aavyo|thayo|hato|hati|was|were|did|fell|rained|raat|subah se',
    ['हुई', 'हुआ', 'पड़ी', 'पड़ा', 'बरसा', 'बरसी', 'आई', 'गया', 'गई', 'थी', 'था', 'પડ્યો', 'આવ્યો', 'થયો', 'હતો', 'હતી']),
  future: rule('hogi|hoga|aayegi|aaegi|aayega|aaega|padegi|padega|rahegi|rahega|chalegi|will|tomorrow|parso|agle|aage|aane wale|aavshe|padshe|thashe|raheshe|forecast',
    ['होगी', 'होगा', 'आएगी', 'आएगा', 'पड़ेगी', 'रहेगी', 'परसों', 'अगले', 'આવશે', 'પડશે', 'રહેશે', 'થશે']),
  weather: rule('baarish|barish|barsat|barsaat|varsad|varsaad|rain|raining|mausam|mosam|weather|hawa|hava|wind|pavan|garmi|thand|thandi|tapman|temperature|badal|vadal|clouds|cloudy',
    ['बारिश', 'बरसात', 'मौसम', 'हवा', 'गर्मी', 'ठंड', 'तापमान', 'बादल', 'વરસાદ', 'હવામાન', 'પવન', 'ગરમી', 'ઠંડી', 'વાદળ']),
  wind: rule('hawa|hava|wind|windy|pavan|aandhi', ['हवा', 'पवन', 'પવન']),
  temp: rule('garmi|thand|thandi|tapman|temperature|cold|hot|garam', ['गर्मी', 'ठंड', 'तापमान', 'ગરમી', 'ઠંડી']),
  week: rule('hafta|hafte|week|saat din|agle din|aavta athvadiya', ['हफ्ते', 'हफ़्ते', 'सप्ताह', 'અઠવાડિય']),
  today: rule('aaj|today|aaje', ['आज', 'આજે']),
  about: rule('meghnaad|meghnad|megh nad|megh sabha|meghsabha|tum kaun|aap kaun|tu kaun|kaun ho|kaun hai tu|kya kar sakte|kya karte ho|kya kar sakta|kaise kaam|kaise chalta|who are you|what are you|what can you|how do you work|help|madad|tame kon|tamne shu|shu kari shako',
    ['मेघनाद', 'मेघ सभा', 'मेघसभा', 'तुम कौन', 'आप कौन', 'कौन हो', 'क्या कर सकते', 'क्या करते हो', 'कैसे काम', 'मदद', 'મેઘનાદ', 'મેઘ સભા', 'તમે કોણ', 'શું કરી શકો', 'મદદ']),
  onset: rule('monsoon|mansoon|monsun|chomasu|chaumasa|chaumasu|onset|baarish shuru|barsaat shuru|varsad shuru', ['मानसून', 'मॉनसून', 'चौमासा', 'ચોમાસ']),
  dayAfter: rule('parso|day after', ['परसों']),
};

const EVENTS = {
  hail: rule('ole|ola|oley|olay|olle|hail|hailstorm|hailstones|garaa', ['ओले', 'ओला', 'करा पड', 'કરા']),
  flood: rule('baadh|badh|flood|flooding|bah gaya|bah gayi|beh gaya|beh gayi|bah gaye|tanka toota', ['बाढ़', 'बाढ', 'बह गय', 'પૂર']),
  storm: rule('aandhi|andhi|toofan|toofaan|tufan|toophan|storm|cyclone|vavazodu|vavajodu|chakravat|tez hawa|jordar pavan',
    ['आंधी', 'आँधी', 'तूफान', 'तूफ़ान', 'चक्रवात', 'વાવાઝોડ', 'તોફાન']),
  lightning: rule('bijli gir\\w*|bijli pad\\w*|bijli padi|lightning|thunderbolt|vijli padi|vij padi', ['बिजली गिर', 'बिजली पड़', 'વીજળી પડ', 'વીજળી']),
  pest: rule('keeda|keede|kida|kide|keet|illi|ilii|sundi|makhi|safed makhi|maahu|mahu|tiddi|insect|insects|pest|pests|worm|worms|jivat|jiwat|iyal|caterpillar|aphid|aphids|whitefly|thrips|termite|deemak|udhai',
    ['कीड़', 'कीड', 'इल्ली', 'सुंडी', 'माहू', 'टिड्डी', 'दीमक', 'સૂંડી', 'જીવાત', 'ઈયળ', 'ઇયળ', 'ઉધઈ', 'મોલો']),
  disease: rule('rog|bimari|beemari|disease|fungus|phaphund|jhulsa|sadan|sad gaya|sad gayi|sad rahi|galan|peele|peeli|pila|pile|yellow|yellowing|blight|wilt|ukhera|sukaro|kala dhabba|dhabbe|spots',
    ['रोग', 'बीमारी', 'झुलसा', 'पीले', 'पीली', 'फफूंद', 'धब्बे', 'સુકારો', 'રોગ', 'ફૂગ', 'પીળા', 'પીળી', 'ડાઘ']),
  lodging: rule('fasal gir\\w*|fasal let\\w*|fasal so gayi|lodging|paudhe gir\\w*|chhod gir\\w*|paak dhali', ['फसल गिर', 'पौधे गिर', 'પાક ઢળ', 'પાક પડી']),
  wilting: rule('fasal sookh\\w*|fasal sukh\\w*|paudhe sookh\\w*|paudhe sukh\\w*|murjha\\w*|drying up|crop is dry|paak sukay\\w*|chhod sukh\\w*',
    ['फसल सूख', 'पौधे सूख', 'मुरझा', 'પાક સુકાય', 'છોડ સુકાય', 'કરમાઈ']),
};

// Questions we will not answer, whoever asks: doses and products, money, insurance amounts.
const HANDOFF = {
  chemical: rule('kaunsi dawa|kaun si dawa|konsi dawa|kaunsa spray|kitni dawa|dawa ka naam|dose|dosage|ml|millilitre|milliliter|per litre|litre mein|pesticide|insecticide|fungicide|herbicide|weedicide|keetnashak|kitnashak|dava kai|dava ketli',
    ['कौन सी दवा', 'कौनसी दवा', 'कितनी दवा', 'कीटनाशक', 'દવા કઈ', 'કઈ દવા', 'કેટલી દવા']),
  fertiliser: rule('khaad|khad|khat|urea|yuria|dap|npk|potash|fertili[sz]er|fertili[sz]ers|manure|gobar|vermicompost|khatar',
    ['खाद', 'यूरिया', 'डीएपी', 'ખાતર', 'યુરિયા']),
  money: rule('daam|dam|bhav|bhaav|rate|price|prices|mandi|loan|karz|karza|karja|bank|paisa|paise|rupaye|rupees|rs|subsidy|yojana|scheme|kitne ka|kimat|kimmat|sahay',
    ['दाम', 'भाव', 'मंडी', 'कर्ज', 'कर्ज़', 'लोन', 'पैसा', 'पैसे', 'रुपये', 'सब्सिडी', 'योजना', 'કિંમત', 'ભાવ', 'લોન', 'સહાય', 'યોજના']),
  insurance: rule('bima|beema|insurance|claim|muavza|muavja|compensation|pmfby|fasal bima|vimo', ['बीमा', 'मुआवजा', 'मुआवज़ा', 'વીમો', 'વળતર']),
};

const ACTIONS = {
  sow: rule('bo|boun|bou|boon|boyun|boyein|boye|boyen|bona|boni|bone|buvai|buwai|bovni|bijai|sow|sowing|plant it|vav|vavu|vavvu|vavni|vavetar|vaavni|vaavu',
    ['बोऊ', 'बोऊँ', 'बोऊं', 'बोना', 'बोनी', 'बो दू', 'बो दूँ', 'बुवाई', 'बुआई', 'વાવ']),
  irrigate: rule('sinchai|sinchaai|sichai|piyat|irrigat\\w*|paani (?:doon|du|dun|dena|de du|de doon|lagaun|lagau|chhodun|chodu|aapu|apu|pilau|pilaun)|water the|water my|water it',
    ['सिंचाई', 'पानी दूँ', 'पानी दूं', 'पानी दे', 'पानी लगा', 'પિયત', 'પાણી આપ', 'પાણી પાવ']),
  spray: rule('chhidkav|chidkav|chhidkaw|chhidkao|spray|spraying|chhantkav|chhatkav|chhantkaav|dawa (?:daal\\w*|dal\\w*|chhid\\w*|maar\\w*|chhant\\w*)',
    ['छिड़काव', 'छिडकाव', 'स्प्रे', 'दवा डाल', 'દવા છાંટ', 'છંટકાવ', 'સ્પ્રે']),
  harvest: rule('kaat|kaatun|kaatu|kaatoon|katai|kataai|kaatna|harvest|harvesting|lanani|lanni|vadhni|vaadhu|nikalun|ukhadun',
    ['काटू', 'काटूँ', 'कटाई', 'काट ल', 'લણ', 'વાઢ']),
  frost: rule('pala|paala|frost|him|hima|thand se bachav\\w*|thand se bachau|thari', ['पाला', 'पाले', 'હિમ']),
};

const CROP_WORDS = {
  groundnut: rule('moongfali|mungfali|moongphali|mungphali|magfali|magphali|singdana|sing|groundnut|groundnuts|peanut|peanuts', ['मूंगफली', 'मूँगफली', 'મગફળી', 'સીંગ']),
  jeera: rule('jeera|jira|jiru|jeeru|cumin', ['जीरा', 'જીરું', 'જીરુ']),
  wheat: rule('gehun|gehu|gehoon|genhu|ghau|ghaun|wheat', ['गेहूं', 'गेहूँ', 'ઘઉં']),
};
const OTHER_CROPS = rule('kapas|kapaas|cotton|bajra|bajri|jowar|juvar|makka|makai|maize|corn|soyabean|soybean|chana|til|sesame|arhar|tur|toor|tuver|dhaan|rice|paddy|chawal|sarson|mustard|ganna|sugarcane|sherdi|pyaz|onion|dungli|aloo|potato|batata|tamatar|tomato|mirch|chilli|kela|banana|castor|arandi|erandi|divela|moong|urad|udad|lehsun|lasan|garlic|dhaniya|coriander|isabgol|variyali|saunf|fennel|methi',
  ['कपास', 'बाजरा', 'ज्वार', 'मक्का', 'सोयाबीन', 'चना', 'तिल', 'अरहर', 'तुअर', 'धान', 'चावल', 'सरसों', 'गन्ना', 'प्याज', 'आलू', 'टमाटर', 'मिर्च', 'केला',
    'કપાસ', 'બાજરી', 'જુવાર', 'મકાઈ', 'ચણા', 'તલ', 'તુવેર', 'ડાંગર', 'શેરડી', 'ડુંગળી', 'બટાકા', 'મરચ', 'એરંડા', 'દિવેલા', 'મગ ', 'અડદ', 'લસણ', 'ધાણા', 'વરિયાળી']);
const OTHER_CROP_NAME = (t, raw) => {
  const m = t.match(OTHER_CROPS.roman) ?? raw.match(OTHER_CROPS.native);
  return m ? m[0].trim().replace(/^[\s,.;:!?।"'(]+/u, '') : null;
};

/** The farmer's sentence sorted by the word rules: { intent, subtype?, crop?, question?, otherCrop?, sure } */
export function classify(text) {
  const raw = String(text ?? '').normalize('NFC').toLowerCase();
  const t = normalise(raw);
  const words = t.split(/\s+/).filter(Boolean);
  if (!words.length) return { intent: 'done', sure: true };
  if (words.length <= 4 && hit(R.done, t, raw) && !hit(R.weather, t, raw)) return { intent: 'done', sure: true };

  if (hit(R.about, t, raw)) return { intent: 'about', sure: true };
  for (const [subtype, r] of Object.entries(EVENTS)) {
    if (hit(r, t, raw)) return { intent: 'event', subtype, sure: true };
  }
  for (const [subtype, r] of Object.entries(HANDOFF)) {
    if (hit(r, t, raw)) return { intent: 'handoff', subtype, sure: true };
  }
  const action = Object.entries(ACTIONS).find(([, r]) => hit(r, t, raw))?.[0];
  if (action) {
    const crop = Object.entries(CROP_WORDS).find(([, r]) => hit(r, t, raw))?.[0] ?? null;
    const other = crop ? null : OTHER_CROP_NAME(t, raw);
    if (other) return { intent: 'handoff', subtype: 'crop', otherCrop: other, question: action, sure: true };
    return { intent: 'decision', crop, question: action, sure: true };
  }
  const isFuture = hit(R.future, t, raw);
  const isQuestion = hit(R.question, t, raw) || raw.includes('?');
  const isPast = hit(R.past, t, raw);
  if (hit(R.onset, t, raw) && (isQuestion || isFuture)) return { intent: 'forecast', subtype: 'onset', sure: true };
  if (hit(R.weather, t, raw) && (isFuture || (isQuestion && !isPast))) {
    const subtype = hit(R.wind, t, raw) ? 'wind' : hit(R.temp, t, raw) ? 'temp' : 'rain';
    const when = hit(R.week, t, raw) ? 'week' : hit(R.today, t, raw) ? 'today' : hit(R.dayAfter, t, raw) ? 'dayAfter' : 'tomorrow';
    return { intent: 'forecast', subtype, when, sure: true };
  }
  const { report } = parseReport({ text });
  const rainSaid = report.durationMin != null || report.intensity != null || report.soilClass != null || report.waterlogging != null;
  if (rainSaid && !isFuture) return { intent: 'rain_report', sure: true };
  if (hit(R.weather, t, raw) && isPast) return { intent: 'rain_report', sure: true };
  if (OTHER_CROP_NAME(t, raw)) return { intent: 'handoff', subtype: 'crop', otherCrop: OTHER_CROP_NAME(t, raw), sure: false };
  return { intent: 'unknown', sure: false };
}

// ---------- spoken answers (numbers always from code) ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayName = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const r1 = (x) => Math.round(x * 10) / 10;
const cap = (s) => String(s).charAt(0).toUpperCase() + String(s).slice(1);

const SAY = {
  hi: {
    hail: (n) => `${n} bhai, ole girne ki khabar likh li hai. Fasal bima hai to nuksaan ki suchna 72 ghante ke andar ${PMFBY} par dijiye, aur khet ki photo le lijiye.`,
    flood: (n) => `${n} bhai, khet mein baadh ki khabar likh li hai. Fasal bima hai to nuksaan ki suchna 72 ghante ke andar ${PMFBY} par dijiye, aur khet ki photo le lijiye.`,
    storm: (n) => `${n} bhai, aandhi ki khabar likh li hai. Fasal ke nuksaan par salah ke liye Kisan Call Centre ${KCC} par muft call kijiye.`,
    lightning: (n) => `${n} bhai, bijli girne ki khabar likh li hai. Garaj ke samay khule khet mein ya ped ke neeche mat rukiye, pakke ghar mein rahiye.`,
    pest: (n, extra) => `${n} bhai, keede ki khabar likh li hai. Kaunsi dawa aur kitni, yeh main nahi batata, galat dawa se nuksaan hota hai. Kisan Call Centre ${KCC} par muft salah lijiye, subah 6 se raat 10 baje tak.${extra}`,
    disease: (n, extra) => `${n} bhai, fasal mein rog ki khabar likh li hai. Dawa ki salah main nahi deta. Kisan Call Centre ${KCC} par muft poochiye, subah 6 se raat 10 baje tak.${extra}`,
    lodging: (n) => `${n} bhai, fasal girne ki khabar likh li hai. Nuksaan par salah ke liye Kisan Call Centre ${KCC} par muft call kijiye.`,
    wilting: (n, extra) => `${n} bhai, fasal sookhne ki khabar likh li hai.${extra} Sinchai ka sawaal ho to poochiye: sinchai karun?`,
    sprayRain: (p) => ` Dhyan rahe: agle do din baarish ki sambhavna ${p} pratishat hai, chhidkav dhul sakta hai.`,
    rainSoon: (mm, p) => ` Agle teen din mein ${mm} mm baarish ka anumaan hai, sambhavna ${p} pratishat.`,
    chemical: (n) => `${n} bhai, dawa ka naam aur matra main nahi batata, galat matra se fasal aur sehat dono ko nuksaan hota hai. Kisan Call Centre ${KCC} par muft salah lijiye, subah 6 se raat 10 baje tak.`,
    fertiliser: (n) => `${n} bhai, khaad ki matra aur samay main nahi batata, yeh mitti ki jaanch par nirbhar hai. Kisan Call Centre ${KCC} par muft poochiye.`,
    money: (n) => `${n} bhai, bhav, paise aur yojana ki jaankari mere paas nahi hai. Kisan Call Centre ${KCC} par poochiye.`,
    insurance: (n) => `${n} bhai, fasal bima ke liye ${PMFBY} par call kijiye. Ole ya baadh se nuksaan ho to suchna 72 ghante ke andar deni hoti hai.`,
    crop: (n, c) => `${n} bhai, abhi main moongfali, jeera aur gehun ki salah deta hoon, ${c} ki nahi. ${cap(c)} ke liye Kisan Call Centre ${KCC} par poochiye. Baarish aur mausam ka haal main bata sakta hoon.`,
    unknown: (n) => `${n} bhai, yeh main theek se samajh nahi paaya. Main baarish, mausam aur buvai mein madad karta hoon, jaise: kal baarish hogi? ya moongfali boun? Kheti ke doosre sawaal ke liye Kisan Call Centre ${KCC} par muft poochiye.`,
    farm: (n) => `${n} bhai, iska pakka jawab mere paas nahi hai. Kisan Call Centre ${KCC} par muft poochiye, subah 6 se raat 10 baje tak. Aapka sawaal maine likh liya hai.`,
    about: (n) => `${n} bhai, main MEGHNAAD hoon, baarish aur buvai ka saathi. Aap baarish ki khabar dijiye, ya poochiye: kab boun, sinchai karun, kal baarish hogi? Megh Sabha mere chaar salahkaar hain: satellite, mausam ka hisaab, aas-paas ke kisan aur purani kahavatein. Chaaron ki baat sunkar main batata hoon: abhi bo do, ya ruko.`,
    off_topic: (n) => `${n} bhai, main sirf baarish, mausam aur kheti ke faislon mein madad karta hoon. Yeh sawaal mere bas ka nahi hai.`,
    rain: (n, day, mm, p) => (mm < 1 && (p ?? 0) < 30
      ? `${n} bhai, ${day} baarish ki ummeed kam hai: sambhavna ${p ?? 0} pratishat, ${mm} mm.`
      : `${n} bhai, ${day} ${mm} mm baarish ka anumaan hai${p != null ? `, sambhavna ${p} pratishat` : ''}.`),
    week: (n, sum, maxDay, max) => (sum < 2
      ? `${n} bhai, agle saat din mein baarish ki ummeed nahi hai, kul ${sum} mm.`
      : `${n} bhai, agle saat din mein kul ${sum} mm baarish ka anumaan hai, sabse zyada ${maxDay} ko, ${max} mm.`),
    wind: (n, day, w) => `${n} bhai, ${day} hawa ${w} kilometre prati ghanta tak rahegi.`,
    temp: (n, day, hi, lo) => `${n} bhai, ${day} din mein ${hi} degree aur raat mein ${lo} degree rahega.`,
    archive: (n, d, parts) => `${n} bhai, ${d} ke din ke forecast ne agle saat din ke liye ${parts} baarish batayi thi.`,
    noArchive: (n, d) => `${n} bhai, ${d} ke din ka forecast hamare paas nahi hai. 2024 se pehle ke forecast save nahi hue.`,
    onset: (n, d) => `${n} bhai, yahan monsoon aam taur par ${d} ke aas-paas shuru hota hai, pichhle 30 saal ke hisaab se. Pehli baarish ke baad mitti mein 50 mm nami aane tak buvai mat kijiye.`,
    days: { today: 'aaj', tomorrow: 'kal', dayAfter: 'parso' },
  },
  en: {
    hail: (n) => `${n}, I have noted the hail. If your crop is insured, report the loss on ${PMFBY} within 72 hours, and take photos of the field.`,
    flood: (n) => `${n}, I have noted the flooding. If your crop is insured, report the loss on ${PMFBY} within 72 hours, and take photos of the field.`,
    storm: (n) => `${n}, I have noted the storm. For crop damage, call the Kisan Call Centre on ${KCC}, free.`,
    lightning: (n) => `${n}, I have noted the lightning. During thunder, stay out of open fields and away from trees; shelter in a solid building.`,
    pest: (n, extra) => `${n}, I have noted the insects. I don't name pesticides or doses; the wrong one does harm. Call the Kisan Call Centre on ${KCC}, free, 6 am to 10 pm.${extra}`,
    disease: (n, extra) => `${n}, I have noted the crop disease. I don't advise on chemicals. Call the Kisan Call Centre on ${KCC}, free, 6 am to 10 pm.${extra}`,
    lodging: (n) => `${n}, I have noted the fallen crop. For advice on the damage, call the Kisan Call Centre on ${KCC}, free.`,
    wilting: (n, extra) => `${n}, I have noted the drying crop.${extra} Ask me "should I irrigate?" if you want.`,
    sprayRain: (p) => ` Note: a ${p} percent chance of rain in the next two days could wash a spray off.`,
    rainSoon: (mm, p) => ` The forecast shows ${mm} mm in the next three days, ${p} percent chance.`,
    chemical: (n) => `${n}, I don't give pesticide names or doses; the wrong dose harms the crop and you. Call the Kisan Call Centre on ${KCC}, free, 6 am to 10 pm.`,
    fertiliser: (n) => `${n}, fertiliser amounts depend on a soil test, so I don't give them. Call the Kisan Call Centre on ${KCC}, free.`,
    money: (n) => `${n}, I don't have prices, loans or scheme details. Ask the Kisan Call Centre on ${KCC}.`,
    insurance: (n) => `${n}, for crop insurance call ${PMFBY}. Losses from hail or flooding must be reported within 72 hours.`,
    crop: (n, c) => `${n}, I advise on groundnut, cumin and wheat for now, not ${c}. For ${c}, ask the Kisan Call Centre on ${KCC}. I can still tell you about rain and weather.`,
    unknown: (n) => `${n}, I didn't quite understand that. I help with rain, weather and sowing, for example: will it rain tomorrow? or should I sow groundnut? For other farming questions, call the Kisan Call Centre on ${KCC}, free.`,
    farm: (n) => `${n}, I don't have a sure answer to that. Ask the Kisan Call Centre on ${KCC}, free, 6 am to 10 pm. I have written down your question.`,
    about: (n) => `${n}, I am MEGHNAAD, your rain and sowing helper. Tell me about the rain, or ask: when should I sow, should I irrigate, will it rain tomorrow? The Megh Sabha is my council of four advisers: the satellite, the weather maths, the farmers nearby and the old sayings. I listen to all four and tell you: sow now, or wait.`,
    off_topic: (n) => `${n}, I only help with rain, weather and farm decisions. That question is outside what I know.`,
    rain: (n, day, mm, p) => (mm < 1 && (p ?? 0) < 30
      ? `${n}, rain is unlikely ${day}: ${p ?? 0} percent chance, ${mm} mm.`
      : `${n}, the forecast shows ${mm} mm of rain ${day}${p != null ? `, ${p} percent chance` : ''}.`),
    week: (n, sum, maxDay, max) => (sum < 2
      ? `${n}, no rain is expected in the next seven days, ${sum} mm in all.`
      : `${n}, the next seven days show ${sum} mm in all, most on ${maxDay}, ${max} mm.`),
    wind: (n, day, w) => `${n}, wind ${day} up to ${w} kilometres an hour.`,
    temp: (n, day, hi, lo) => `${n}, ${day}: ${hi} degrees by day and ${lo} at night.`,
    archive: (n, d, parts) => `${n}, on ${d} the forecasts showed ${parts} of rain for the next seven days.`,
    noArchive: (n, d) => `${n}, I have no forecast saved for ${d}. Forecasts before 2024 were not archived.`,
    onset: (n, d) => `${n}, the monsoon here usually sets in around ${d}, going by the last 30 years. After the first rain, wait until the soil has had 50 mm before sowing.`,
    days: { today: 'today', tomorrow: 'tomorrow', dayAfter: 'the day after tomorrow' },
  },
};

const langOf = (lang) => (String(lang ?? '').startsWith('en') ? 'en' : 'hi');

/** Next days of the live forecast from `date`: [{ date, rainMm, chancePct, tmaxC, tminC, windKmh }]. */
async function forecastDays(place, date, n = 7) {
  const fc = await forecast(place.lat, place.lon);
  const d = fc.daily;
  const i0 = Math.max(0, d.time.indexOf(date));
  const days = d.time.slice(i0, i0 + n).map((day, k) => ({
    date: day, rainMm: r1(d.precipitation_sum[i0 + k] ?? 0), chancePct: d.precipitation_probability_max?.[i0 + k] ?? null,
    tmaxC: d.temperature_2m_max[i0 + k], tminC: d.temperature_2m_min[i0 + k], windKmh: d.wind_speed_10m_max?.[i0 + k] ?? null,
  }));
  return { days, live: fc.live, source: `Open-Meteo Forecast API (${fc.live ? 'live' : `cached ${String(fc.fetchedAt ?? '').slice(0, 10)}`})` };
}

async function weather({ cls, place, date, live, L, name, district }) {
  if (cls.subtype === 'onset') {
    // The coming season's usual start: this year's if it is still ahead, else next year's.
    let y = Number(date.slice(0, 4));
    let on = usualOnset(district ?? 'Amreli', y);
    if (on && on < date) on = usualOnset(district ?? 'Amreli', ++y);
    if (!on) return { text: L.unknown(name), sources: [] };
    return { text: L.onset(name, dayName(on)), sources: ['IMD 0.25 deg gridded rainfall: median onset (20 mm in 3 days) over the previous 30 monsoons'] };
  }
  if (!live) {
    const arch = await archivedForecast(place.lat, place.lon, date);
    const runs = arch ? Object.entries(arch.models).filter(([, s]) => s.every((v) => v != null)) : [];
    if (!runs.length) return { text: L.noArchive(name, dayName(date)), sources: [] };
    const NAME = { ecmwf_ifs025: 'ECMWF', gfs_seamless: 'GFS' };
    const parts = runs.map(([m, s]) => `${NAME[m] ?? m} ${r1(s.reduce((a, b) => a + b, 0))} mm`).join(L === SAY.en ? ' and ' : ' aur ');
    return { text: L.archive(name, dayName(date), parts), sources: [`Open-Meteo Previous Runs API (${arch.live ? 'live' : 'cached'})`] };
  }
  const { days, source } = await forecastDays(place, date, 8);
  const pick = days[{ today: 0, tomorrow: 1, dayAfter: 2 }[cls.when] ?? 1] ?? days[1] ?? days[0];
  const dayWord = L.days[cls.when] ?? L.days.tomorrow;
  if (cls.subtype === 'wind' && pick.windKmh != null) return { text: L.wind(name, dayWord, Math.round(pick.windKmh)), sources: [source] };
  if (cls.subtype === 'temp') return { text: L.temp(name, dayWord, Math.round(pick.tmaxC), Math.round(pick.tminC)), sources: [source] };
  if (cls.when === 'week') {
    const next = days.slice(1, 8);
    const sum = r1(next.reduce((a, x) => a + x.rainMm, 0));
    const top = [...next].sort((a, b) => b.rainMm - a.rainMm)[0];
    return { text: L.week(name, sum, dayName(top.date), top.rainMm), sources: [source] };
  }
  return { text: L.rain(name, dayWord, pick.rainMm, pick.chancePct), sources: [source] };
}

/** A spray or a drying crop is judged against the coming rain (live mode only). */
async function rainExtra({ subtype, place, live, L }) {
  if (!live || !['pest', 'disease', 'wilting'].includes(subtype)) return '';
  try {
    const { days } = await forecastDays(place, todayIST(), 4);
    const next = days.slice(1, 4);
    const chance = Math.max(...next.slice(0, 2).map((d) => d.chancePct ?? 0));
    if (subtype === 'wilting') return L.rainSoon(r1(next.reduce((a, d) => a + d.rainMm, 0)), Math.max(...next.map((d) => d.chancePct ?? 0)));
    return chance >= 40 ? L.sprayRain(chance) : '';
  } catch { return ''; }
}

// ---------- the LLM, only for what the rules can't place ----------
export const LLM_ASK_PROMPT = `You are MEGHNAAD, a phone assistant for a small farmer in India.
You get FACTS (JSON) and the farmer's sentence. First decide what the sentence is:
"rain_report" (rain that already fell), "decision" (asks whether to sow, irrigate, spray, protect from frost or harvest),
"forecast" (asks about coming rain, wind or temperature), "event" (reports hail, storm, lightning, flood, insects,
crop disease, fallen or drying crop), "about" (asks what MEGHNAAD or the Megh Sabha is or can do), "answer" (a farming or
weather question you can answer from FACTS alone), "off_topic" (not about farming, crops, soil, water, animals or weather
at all, e.g. politics, cricket, films) or "handoff" (a farming question you can't answer from FACTS).
Speech recognition may mishear words; if a word looks misheard (e.g. "Lok Sabha" for "Megh Sabha"), judge by the rest.
Rules for "answer": at most 2 short spoken sentences in LANGUAGE; every number you say must appear in FACTS;
never name a pesticide, fertiliser, medicine or dose; never talk about prices, money, loans or insurance amounts.
If unsure, use "handoff".
Reply with JSON only: {"intent": "...", "question": "sow|irrigate|spray|frost|harvest|null",
"crop": "groundnut|jeera|wheat|null", "event": "hail|storm|lightning|flood|pest|disease|lodging|wilting|null", "answer": "..."}`;

const BANNED = /\b(ml|millilit\w*|gram|grams|kg|litre|liter|per acre|per bigha|rupees?|rupaye|rs\.?|₹|loan|price|bhav|dose|dosage|pesticide|insecticide|fungicide|urea|dap|npk)\b|₹/i;

/** Every number in the LLM's answer must appear in the facts (or the farmer's own sentence). */
export function numbersGrounded(answer, facts, question = '') {
  const pool = new Set(`${JSON.stringify(facts)} ${question}`.match(/\d+(?:\.\d+)?/g) ?? []);
  return (String(answer).match(/\d+(?:\.\d+)?/g) ?? []).every((n) => pool.has(n));
}

async function factsFor({ f, place, date, live, crop }) {
  const facts = { village: place.village, district: f.district, date, crop: CROPS[crop]?.names?.en ?? crop, helplines: { kisanCallCentre: KCC, cropInsurance: PMFBY } };
  try {
    if (live) facts.forecastNext7Days = (await forecastDays(place, date, 8)).days.slice(1);
  } catch { /* facts without a forecast */ }
  const soil = soilAt(place.lat, place.lon);
  if (soil) facts.soil = { texture: soil.texture, waterHoldingMm: soil.awcMm };
  const rules = CROPS[crop];
  if (rules?.rainfed) facts.usualMonsoonStart = usualOnset(f.district ?? 'Amreli', Number(date.slice(0, 4)));
  if (rules) facts.sowingWindow = rules.sowWindow;
  return facts;
}

// ---------- the log of everything farmers said ----------
const LOG = [];
let seq = 0;
export const asks = ({ date } = {}) => LOG.filter((a) => !date || a.date === date).slice().reverse();
function log(entry) {
  const saved = { id: `q-${Date.now().toString(36)}-${++seq}`, ts: new Date().toISOString(), ...entry };
  LOG.push(saved);
  if (LOG.length > 500) LOG.shift();
  broadcast('ask', saved);
  return saved;
}

/**
 * Sort one sentence and answer it. Returns { intent, subtype?, crop?, question?, speech, sources, via, id }.
 * speech is null for rain_report (the call asks the rain questions) and decision (the Megh Sabha speaks).
 */
export async function ask({ farmerId = 'ramesh', text = '', lang, date } = {}) {
  const f = farmer(farmerId);
  const today = todayIST();
  const day = date ?? today;
  const live = day >= addDays(today, -1);
  const L = SAY[langOf(lang ?? f.lang)];
  const name = f.name;
  const place = { village: f.village, lat: f.lat, lon: f.lon };
  let cls = classify(text);
  let via = 'rules';

  if (cls.intent === 'unknown' && llmEnabled()) {
    const facts = await factsFor({ f, place, date: day, live, crop: f.crop });
    const reply = extractJson(await askLLM({ system: LLM_ASK_PROMPT, timeoutMs: 12_000,
      user: JSON.stringify({ LANGUAGE: langOf(lang ?? f.lang) === 'en' ? 'English' : 'Hinglish (Hindi in Roman letters)', FACTS: facts, sentence: text }) }));
    via = 'llm';
    const ok = (v, list) => (list.includes(v) ? v : null);
    if (reply?.intent === 'answer' && typeof reply.answer === 'string' && reply.answer.length <= 400
      && !BANNED.test(reply.answer) && numbersGrounded(reply.answer, facts, text)) {
      const out = { intent: 'answer', speech: { text: reply.answer.trim(), lang: lang ?? f.lang }, sources: ['LLM answer from MEGHNAAD facts; every number checked'], via };
      return { ...out, id: log({ farmerId: f.id, date: day, village: place.village, text, intent: 'answer', via }).id };
    }
    if (reply?.intent === 'decision' && ok(reply.question, Object.keys(ACTIONS))) cls = { intent: 'decision', question: reply.question, crop: ok(reply.crop, Object.keys(CROPS)) };
    else if (reply?.intent === 'forecast') cls = { intent: 'forecast', subtype: 'rain', when: 'tomorrow' };
    else if (reply?.intent === 'event' && ok(reply.event, Object.keys(EVENTS))) cls = { intent: 'event', subtype: reply.event };
    else if (reply?.intent === 'rain_report') cls = { intent: 'rain_report' };
    else if (reply?.intent === 'about') cls = { intent: 'about' };
    else if (reply?.intent === 'off_topic') cls = { intent: 'off_topic' };
    else cls = { intent: 'handoff', subtype: reply?.intent === 'handoff' ? 'farm' : 'unknown' };
  }

  let speech = null, sources = [];
  if (cls.intent === 'about' || cls.intent === 'off_topic') {
    speech = L[cls.intent](name);
  } else if (cls.intent === 'event') {
    const extra = await rainExtra({ subtype: cls.subtype, place, live, L });
    speech = L[cls.subtype](name, extra);
    sources = cls.subtype === 'hail' || cls.subtype === 'flood' ? ['PMFBY guidelines: localised loss reported within 72 hours; Krishi Rakshak helpline 14447']
      : ['Kisan Call Centre, Ministry of Agriculture (mkisan.gov.in)'];
  } else if (cls.intent === 'handoff' || cls.intent === 'unknown') {
    const sub = cls.subtype ?? 'unknown';
    speech = sub === 'crop' ? L.crop(name, cls.otherCrop) : (L[sub] ?? L.unknown)(name);
    sources = ['Kisan Call Centre, Ministry of Agriculture (mkisan.gov.in)'];
    cls = { ...cls, intent: 'handoff', subtype: sub };
  } else if (cls.intent === 'forecast') {
    try {
      ({ text: speech, sources } = await weather({ cls, place, date: day, live, L, name, district: f.district }));
    } catch {
      speech = L.unknown(name);
    }
  }
  const out = { intent: cls.intent, ...(cls.subtype ? { subtype: cls.subtype } : {}), ...(cls.intent === 'decision' ? { crop: cls.crop ?? null, question: cls.question } : {}),
    speech: speech ? { text: speech, lang: lang ?? f.lang } : null, sources, via };
  if (cls.intent === 'done') return out;
  return { ...out, id: log({ farmerId: f.id, date: day, village: place.village, text, intent: cls.intent, subtype: cls.subtype ?? null, via }).id };
}

