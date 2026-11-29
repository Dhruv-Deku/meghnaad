// Sixth set, fresh: chat-style Hinglish (short forms, plz/pls, no vowels), village talk, and questions phrased
// as statements. Scored before any fix.
const H = [];
const add = (intent, ...texts) => texts.forEach((text) => H.push({ text, intent: [].concat(intent) }));
add('rain_report', 'bhai sahab kal raat to jam ke barse badal', 'yaha pe 1 ghanta jhamajham barish', 'aaj barish aayi thi thodi', 'kl rat ko 2 ghnte barish hui',
  'barish hui h abhi', 'pura khet paani se bhara hai', 'nadi mein uphaan aa gaya kal ki baarish se', 'mere gaon me kal achhi barsaat hui', 'raat bhar musladhar',
  'subah se halki halki boonde gir rahi hain', 'abi abi tej barish hui 20 min', 'kheto me pani bhar gya');
add('decision', 'moongfali bo du kya plz bataye', 'buvai ka time h kya', 'gehu me paani de du?', 'spray kr du aaj?', 'jeera bone ka sahi time kab h',
  'mungfali ki boai karni hai kab karu', 'fasal katne ka sahi samay', 'kya ab kheti shuru karu', 'bataiye bijai karu ya nahi', 'paani lagau kya gehun me');
add('forecast', 'kl barish hogi kya plz btao', 'aaj mausam kaisa h', 'agle 3 din barish ke chance', 'kya kal tez dhoop hogi', 'barish kab tak aayegi bhai',
  'is hafte mausam saaf rahega kya', 'kal aasman me badal rahenge', 'aaj tapman kitna h', 'kal subah kohra padega kya', 'monsoon kb aayega');
add('past_rain', 'kal kitni barish hui thi', 'is saal ab tak kitni barsaat hui', 'pichle hafte kitna pani gira tha');
add('no_rain', 'barish nhi hui abhi tak', 'ek mahine se barsaat nahi', 'sukha pad gaya hai idhar', 'boond bhi nhi giri');
add('event', 'olavrishti hui kal', 'fasal par keede lag gye', 'patte pile pad gye', 'aandhi se fasal leti gayi', 'jangli janwar fasal kha gaye', 'bijli giri khet me',
  'sundi ka hamla hai', 'pani bhar gaya fasal sad rahi hai');
add('handoff', 'konsi dawai daalu keede ke liye', 'urea kitni dalni h', 'mandi bhaav kya h', 'pm kisan ki kist kab aayegi', 'bima kaise milega');
add(['greet', 'about', 'prompt'], 'hlo', 'namaste ji kaise ho', 'aap kon ho', 'kya kar skte ho aap', 'ek sawal tha');
add(['done', 'prompt'], 'ok ji', 'thik h', 'thnx', 'dhanyawad ji', 'bas itna hi tha');
add('disagree', 'galat bata rhe ho', 'ye sahi nhi h', 'jhooth bolte ho');
add(['off_topic', 'unknown'], 'mobile me balance kaise dalu', 'aaj match kon jeeta', 'gana sunao koi');
export const heldout5 = () => H;
