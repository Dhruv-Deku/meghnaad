// A second set of sentences written separately from corpus.mjs and never used to tune the rules: longer and
// messier, code-mixed, misspelt, the way speech recognition writes them. It measures how the rules generalise.
const H = [];
const add = (expect, lang, ...texts) => texts.forEach((text) => H.push({ text, lang, expect }));

// rain reports, told like a story
add({ intent: 'rain_report' }, 'hi-IN',
  'kal shaam ko achhi khasi baarish hui do ghante tak', 'raat mein bahut zor se pani gira', 'bhai aaj to jabardast barsaat hui khet bhar gaye',
  'subah se rimjhim chal rahi hai', 'abhi abhi tez barish rukhi hai ek ghante chali', 'barish hui hai thodi der', 'kal raat 3 ghante lagatar baarish hui',
  'humare gaon mein kal baarish hui', 'aadhe ghante ki baarish hui bas', 'ek ghanta jordar varsha hui', 'pani pani ho gaya khet mein', 'kal raat ko jam ke baarish hui',
  'teen chaar ghante baarish hui', 'kal 40 mm paani gira', 'dhai inch baarish hui hai', 'chaar inch varsad padyo che', 'sir yesterday heavy rain two hours',
  'rain came for one hour', 'last night it rained a lot', 'it poured for three hours', 'there was light drizzle in the morning',
  'कल रात दो घंटे जोरदार बारिश हुई', 'आज सुबह से हल्की बारिश हो रही है', 'खेत में घुटनों तक पानी भरा है', 'रात भर पानी गिरा', 'तीन घंटे मूसलाधार पानी बरसा',
  'kale ratre be kalak varsad padyo', 'aaje savare dhodhmar varsad aavyo', 'khetar ma pani bharai gayu', 'ratre jordar varsad hato',
  'કાલે રાત્રે બે કલાક જોરદાર વરસાદ પડ્યો', 'આજે સવારથી ધીમો વરસાદ ચાલુ છે', 'ખેતરમાં ગોઠણ સુધી પાણી છે', 'બે ઇંચ વરસાદ પડ્યો');
// decisions, many ways
add({ intent: 'decision', question: 'sow' }, 'hi-IN',
  'moongfali ki buai kar du kya', 'sir groundnut sowing kar sakte hai abhi', 'bijai karne ka sahi time hai kya', 'moongfali bone ka time aa gaya kya',
  'kya abhi buvai karna sahi rahega', 'moongfali lagaun kya', 'jeera kab bona chahiye', 'gehun ki buvai ka sahi samay kya hai', 'should i plant groundnut now',
  'is it ok to sow today', 'मूंगफली की बुआई कर दूं क्या', 'अभी बुवाई करूं या रुकूं', 'गेहूं कब बोना चाहिए', 'magfali vavvani che', 'vavni kari daun',
  'મગફળીની વાવણી કરી દઉં?', 'હવે વાવણી કરાય?', 'જીરું ક્યારે વાવવું?');
add({ intent: 'decision', question: 'irrigate' }, 'hi-IN',
  'gehun ko pani dena hai kya', 'aaj sinchai kar du', 'irrigation karu kya aaj', 'khet mein paani chhodu kya', 'jeera mein pani kab dena hai',
  'do i need to water the wheat', 'गेहूं को पानी देना है क्या', 'आज सिंचाई कर दूं', 'ghau ne pani aapvu che', 'ઘઉંમાં પાણી આપવું છે?', 'આજે પિયત કરું?');
add({ intent: 'decision', question: 'spray' }, 'hi-IN',
  'aaj spray karna safe hai', 'dawai ka chhidkav kar sakta hoon kya', 'jeera par spray karu', 'is it safe to spray pesticide today',
  'आज दवा छिड़क सकता हूं', 'આજે દવા છાંટી શકું?');
add({ intent: 'decision', question: 'harvest' }, 'hi-IN',
  'gehun ki katai kab karni hai', 'fasal kaat lu kya', 'moongfali nikal lu kya', 'can i harvest now', 'फसल काट लूं क्या', 'ઘઉંની કાપણી ક્યારે કરું?');
add({ intent: 'decision', question: 'frost' }, 'hi-IN',
  'raat ko pala to nahi padega', 'jeera ko pale se kaise bachaye', 'will there be frost tonight', 'क्या आज रात पाला गिरेगा', 'આજે રાત્રે હિમ પડશે?');
// forecasts
add({ intent: 'forecast' }, 'hi-IN',
  'kal rain hogi kya', 'aaj rain aayegi kya', 'kal barish aane ke chances hai kya', 'baarish ka kya anumaan hai', 'is hafte mausam kaisa rahega',
  'kal dhoop niklegi', 'aaj badal chhaye rahenge kya', 'kal hawa bahut chalegi kya', 'raat ko kitni thand hogi', 'sir tomorrow weather', 'rain forecast for this week',
  'any chance of rain today', 'how hot will it be tomorrow', 'कल बरसात होगी क्या', 'इस हफ्ते बारिश के आसार हैं क्या', 'आज मौसम कैसा रहेगा', 'kale varsad nu shu lage che',
  'aa athvadiye varsad aavshe', 'કાલે વરસાદ પડવાની શક્યતા છે?', 'આ અઠવાડિયે વરસાદ આવશે?', 'આજે ગરમી કેટલી રહેશે?');
add({ intent: 'forecast', subtype: 'onset' }, 'hi-IN', 'monsoon kab tak aayega', 'barsaat kab shuru hogi', 'baarish ka season kab aayega', 'when does the monsoon start here', 'मानसून कब तक आएगा', 'ચોમાસું ક્યારે બેસશે?');
// past rain questions
add({ intent: 'past_rain' }, 'hi-IN', 'kal kitna pani gira', 'pichhle hafte kitni barish hui', 'is season mein kitni baarish hui', 'how much rain this season', 'कल कितना पानी गिरा', 'કાલે કેટલો વરસાદ થયો?');
// no rain
add({ intent: 'no_rain' }, 'hi-IN', 'baarish hi nahi ho rahi', 'kai din se baarish nahi hui', 'pani nahi gira abhi tak', 'it has not rained for weeks', 'बारिश ही नहीं हो रही', 'કેટલા દિવસથી વરસાદ નથી');
// damage
add({ intent: 'event' }, 'hi-IN',
  'kal oley gire sab fasal kharab', 'ole padne se fasal kharab ho gayi', 'tez aandhi mein fasal gir gayi', 'bijli girne se ek bhains mar gayi', 'safed makhi ka prakop hai',
  'gulabi sundi lag gayi kapas mein', 'patton par dhabbe aa gaye', 'paudhe peele pad rahe hain', 'khet mein deemak lag gayi', 'fasal pani mein doob gayi baadh se',
  'there is a locust attack', 'my crop has fungus', 'ओलावृष्टि से फसल खराब', 'पौधे पीले पड़ रहे हैं', 'ઈયળ પડી ગઈ છે', 'પાન પર ડાઘ છે', 'કરા પડવાથી નુકસાન થયું');
// helplines
add({ intent: 'handoff' }, 'hi-IN',
  'keetnashak kaun sa daalu', 'kaun si dawai daalu', 'urea kab dalna hai', 'mandi mein moongfali ka bhav', 'pm kisan ka paisa kab aayega', 'fasal beema ka claim',
  'which spray is best for whitefly', 'कौन सा कीटनाशक डालें', 'यूरिया कितना डालें', 'પાક વીમો કેવી રીતે મળે', 'ખાતર કેટલું નાખું');
// Sowing another crop: answered from its climate needs (FAO ECOCROP + IMD district normals).
add({ intent: 'crop_info' }, 'hi-IN', 'kapas kab boun', 'soyabean ki buvai kab karu');
// small talk
add({ intent: 'greet' }, 'hi-IN', 'namaste ji', 'ram ram bhai', 'hello hello', 'जय राम जी की');
add({ intent: 'about' }, 'hi-IN', 'aap kaun bol rahe ho', 'ye megh sabha kya cheez hai', 'what is meghnaad', 'आप क्या करते हो', 'તમે શું કરો છો?');
add({ intent: 'done' }, 'hi-IN', 'bas itna hi', 'theek hai bhai dhanyavaad', 'nahi kuch nahi', 'chalo theek hai', 'ok thank you', 'बस इतना ही', 'ના, બસ');
add({ intent: 'disagree' }, 'hi-IN', 'ye galat bata rahe ho', 'aisa nahi hai yahan to', 'forecast jhooth hai', 'you are wrong', 'ये गलत है', 'તમે ખોટું કહો છો');

export const heldout = () => H;
