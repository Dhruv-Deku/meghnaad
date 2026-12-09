// Dialect dictionary for spoken rain reports: Hindi, Gujarati and English, in Roman,
// Devanagari and Gujarati script. Everything is mapped to Roman tokens before matching.

// Native-script words -> Roman tokens (applied before lower-casing/tokenising).
export const SCRIPT_MAP = {
  // Devanagari (Hindi)
  'आधा': 'aadha', 'आधे': 'aadhe', 'घंटा': 'ghanta', 'घंटे': 'ghante', 'मिनट': 'minute', 'एक': 'ek', 'दो': 'do',
  'तीन': 'teen', 'डेढ़': 'dedh', 'ढाई': 'dhai', 'पौना': 'pauna', 'सवा': 'sava',
  'तेज़': 'tez', 'तेज': 'tez', 'हल्की': 'halki', 'हल्का': 'halka', 'रिमझिम': 'rimjhim', 'मूसलाधार': 'moosladhaar',
  'बहुत': 'bahut', 'बारिश': 'baarish', 'फिर': 'phir', 'बित्ता': 'bitta', 'बित्ते': 'bitte', 'मिट्टी': 'mitti',
  'गीली': 'geeli', 'सूखी': 'sookhi', 'कीचड़': 'keechad', 'पानी': 'paani', 'भरा': 'bhara', 'भर': 'bhar',
  'निशान': 'nishaan', 'निशानों': 'nishaan', 'बोतल': 'botal', 'बोटल': 'botal', 'तक': 'tak', 'सेंटीमीटर': 'cm', 'सेमी': 'cm',
  'નિશાન': 'nishaan', 'બોટલ': 'botal', 'સુધી': 'sudhi', 'સેન્ટીમીટર': 'cm',
  'रुका': 'ruka', 'जमा': 'jama', 'नहीं': 'nahi', 'नामोनिशान': 'naam', 'नामो निशान': 'naam', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'टखने': 'takhne', 'घुटने': 'ghutne', 'खेत': 'khet',
  'बूंदाबांदी': 'boondabaandi', 'बूँदाबाँदी': 'boondabaandi', 'रात': 'raat', 'सुबह': 'subah', 'सारी': 'saari', 'पूरी': 'poori', 'दिन': 'din', 'शाम': 'shaam',
  'मिमी': 'mm', 'मिलीमीटर': 'mm', 'इंच': 'inch', 'ज़्यादा': 'zyada', 'ज्यादा': 'zyada', 'थोड़ी': 'thodi', 'थोड़ा': 'thoda', 'बजे': 'baje', 'से': 'se',
  // Gujarati script
  'અડધો': 'aadho', 'કલાક': 'kalak', 'મિનિટ': 'minute', 'એક': 'ek', 'બે': 'be', 'દોઢ': 'dodh', 'અઢી': 'adhi',
  'ધોધમાર': 'dhodhmar', 'જોરદાર': 'jordar', 'ભારે': 'bhare', 'હળવો': 'halvo', 'ઝરમર': 'jharmar', 'વરસાદ': 'varsad',
  'પછી': 'pachhi', 'વેંત': 'vent', 'માટી': 'mati', 'ભીની': 'bhini', 'કોરી': 'kori', 'પાણી': 'paani',
  'ભરાયું': 'bharayu', 'ભરાઈ': 'bharai', 'ભરાઇ': 'bharai', 'નથી': 'nathi', 'હજુ': 'haju', 'હજી': 'haju', 'આવ્યો': 'aavyo', 'ખેતર': 'khetar',
  'રાત': 'raat', 'સવાર': 'savar', 'આખી': 'aakhi', 'ગોઠણ': 'ghutne', 'ઘૂંટણ': 'ghutne', 'ઘુંટણ': 'ghutne', 'આખો': 'aakho', 'દિવસ': 'divas', 'ઇંચ': 'inch', 'ઈંચ': 'inch', 'મીમી': 'mm', 'વાગ્યે': 'vagye', 'થી': 'thi', 'થોડો': 'thodo', 'વધારે': 'vadhare',
};

// Chat and SMS shorthand -> the full word, token by token ("barish nhi hui h", "2 ghnte", "kl rat ko").
export const CHAT_MAP = {
  nhi: 'nahi', nai: 'nahi', nahh: 'nahi', h: 'hai', hy: 'hai', he: 'hai', hain: 'hain', kr: 'kar', kro: 'karo', krna: 'karna', krne: 'karne', kru: 'karun', karu: 'karun',
  kon: 'kaun', konsi: 'kaunsi', konsa: 'kaunsa', skte: 'sakte', skta: 'sakta', sakte: 'sakte', ghnte: 'ghante', ghnta: 'ghanta', ghante: 'ghante', ghnt: 'ghante',
  rat: 'raat', kl: 'kal', aj: 'aaj', abi: 'abhi', abhi: 'abhi', gya: 'gaya', gyi: 'gayi', gye: 'gaye', rha: 'raha', rhi: 'rahi', rhe: 'rahe', hua: 'hua', hui: 'hui',
  btao: 'batao', bta: 'bata', btaiye: 'bataiye', bataye: 'bataiye', thnx: 'thanks', thx: 'thanks', thanx: 'thanks', tnx: 'thanks', hlo: 'hello', helo: 'hello', hii: 'hello',
  sawal: 'sawaal', swal: 'sawaal', jada: 'zyada', jyada: 'zyada', bhot: 'bahut', bahot: 'bahut', boht: 'bahut', pls: '', plz: '', plzz: '', please: '',
  mausm: 'mausam', mosm: 'mausam', brish: 'barish', barsat: 'barsaat', paani: 'paani', pani: 'paani', khet: 'khet', kheto: 'kheton', mai: 'main', me: 'mein', mei: 'mein',
  tym: 'time', tme: 'time', smy: 'samay', kb: 'kab', kyu: 'kyun', ky: 'kya', kia: 'kya', ha: 'haan', hn: 'haan',
};

export const NUMBERS = {
  ek: 1, one: 1, do: 2, be: 2, two: 2, teen: 3, tran: 3, three: 3, char: 4, chaar: 4, four: 4,
  paanch: 5, panch: 5, five: 5, chhe: 6, cha: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8,
  nau: 9, nine: 9, das: 10, ten: 10, pandrah: 15, pandar: 15, fifteen: 15, bees: 20, vees: 20, twenty: 20,
  pachees: 25, tees: 30, thirty: 30, chalis: 40, forty: 40, pachas: 50, fifty: 50,
};

// Fractions said before "ghanta/kalak/hour" -> hours.
export const FRACTION_HOURS = {
  aadha: 0.5, aadhe: 0.5, adha: 0.5, aadho: 0.5, adho: 0.5, half: 0.5,
  pauna: 0.75, paun: 0.75, sava: 1.25, dedh: 1.5, dodh: 1.5, dhai: 2.5, adhi: 2.5, adhai: 2.5,
};

export const HOUR_WORDS = 'ghanta|ghante|ghanton|kalak|hour|hours|hr|hrs';
export const MINUTE_WORDS = 'minute|minutes|minat|minit|mint|min|mins';

// Intensity -> typical rain rate in mm/hr. Checked strongest first.
export const INTENSITY = [
  { key: 'downpour', rate: 60, re: /\b(moosladhaar|moosladhar|musladhar|musaladhar|dhodhmar|dhodhmaar|downpour|cloudburst|baadal phat\w*|bahut (tez|tej|zor|jor|bhari|zyada|jyada|jada)|bhayankar|bhayanak|very heavy|heavy downpour)\b/ },
  { key: 'heavy', rate: 30, re: /\b(tez|tej|zor|jor|zordar|jordar|joradar|bhari|bhare|heavy|heavily|dhamakedar|saro|zyada|jyada|jada|khoob|kafi|kaafi|vadhare|a lot|lots)\b/ },
  { key: 'medium', rate: 15, re: /\b(madhyam|theek|thik|normal|moderate|saadharan|sadharan)\b/ },
  { key: 'light', rate: 5, re: /\b(halki|halka|halke|halvo|halvu|dhimi|dheemi|dheemo|rimjhim|dhimo|dhimu|dhimi|phuhaar|phuhar|bauchhar|bauchar|boonda\w*|bunda\w*|jharmar|zarmar|jarmar|jhinu|light|lightly|drizzle|drizzling|thodi|thoda|thodo|zara|chhinte|chhinta|chhante|chhanta|little|a bit)\b/ },
];

// Rain rate a missed-call code stands for: 1 light, 2 heavy, 3 downpour.
export const MISSED_CALLS = { 1: 'light', 2: 'heavy', 3: 'downpour' };

// A full stop splits the sentence, except inside a number: "63.5 mm" is one amount, not "63" and "5 mm".
export const SEGMENT_SPLIT = /\b(?:phir|fir|then|pachhi|pachi|uske baad|baad mein|and then)\b|[,;!?]|(?<!\d)\.|\.(?!\d)/;

export const NEGATION = /\b(nahi|nahin|nai|na|nathi|no|not|didn't|didnt|nope)\b/;
export const WATER = /\b(paani|pani|water|jal)\b/;
export const STANDING = /\b(bhar\w*|ruk\w*|jam\w*|khada|khadu|standing|stood|logged|waterlogged)\b/;
export const DEEP_WATER = /\b(takhn\w*|ghutn\w*|ghunt\w*|goothan|gothan|ghoothan|ankle|knee|waterlogged)\b/;
// "khet bhar gaya" / "khetar bharayu" / "field flooded": the field itself filled up, no water word needed.
export const FIELD_FULL = /\b(khet|khetar|field|farm)\w* (\w+ )?(bhar\w*|flood\w*|doob\w*|dub\w*)\b|\b(paani|pani) (paani|pani)\b/;

// Soil wetness depth words -> centimetres per unit.
export const DEPTH_UNITS = [
  { re: /\b(bitta|bitte|bita|bitto|vent|vet|span|spans|hand ?span)\b/, cm: 20 },
  { re: /\b(ungli|ungal|ungal\w*|aangli|finger|fingers)\b/, cm: 7 },
  { re: /\b(haath|hath|kohni|forearm)\b/, cm: 45 },
  { re: /\b(inch|inches)\b/, cm: 2.5 },
];
export const SOIL_DRY = /\b(sookhi|sukhi|sookha|sukha|kori|koru|dry)\b/;
export const SOIL_SURFACE = /\b(upar se|upar upar|thodi geeli|surface|bhinji|halki geeli)\b/;
export const SOIL_SATURATED = /\b(keechad|kichad|kadav|kaadav|muddy|mud|bhig gay\w*|poori geeli|puri geeli|soaked|saturated)\b/;
export const SOIL_WET = /\b(geeli|gili|bhini|bheeni|wet|moist|nami)\b/;
