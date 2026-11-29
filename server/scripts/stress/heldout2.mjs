// A third set, written after the second was used for tuning: traps (negations, look-alike words, futures that
// sound like reports) and new everyday phrasings. Only measured, never tuned on.
const H = [];
const add = (expect, lang, ...texts) => texts.forEach((text) => H.push({ text, lang, expect }));

// negated damage is not damage
add({ intent: ['unknown', 'no_rain', 'done', 'rain_report', 'prompt', 'disagree'] }, 'hi-IN', 'ole to nahi gire', 'koi keeda nahi laga hai', 'aandhi nahi aayi', 'bijli nahi giri');
// future negatives and doubts are forecasts
add({ intent: 'forecast' }, 'hi-IN', 'baarish nahi hogi kya', 'kya kal bhi baarish nahi aayegi', 'aaj to dhoop hi rahegi na', 'kal ola girne ka khatra hai kya',
  'तूफान आने वाला है क्या', 'kal aandhi aayegi kya', 'will there be hail tomorrow', 'કાલે વાવાઝોડું આવશે?');
// look-alike words
add({ intent: ['unknown', 'handoff'] }, 'hi-IN', 'power plant kab band hoga', 'gaay ko dawa lagaun kya', 'bank kab khulega', 'school ki fees kitni hai');
// everyday rain reports
add({ intent: 'rain_report' }, 'hi-IN', 'thoda sa pani gira tha subah', 'kal halki phuhaar padi', 'bauchhar aayi thi ek ghanta', 'raat ko barsaat hui jordaar',
  'yahan kal 60 mm baarish record hui', 'kheton mein paani bhar aaya', 'bahut baarish hui kal, nadi naale bhar gaye', 'heavy rains since morning', 'aaj savarthi varsad chalu che',
  'कल रात खूब पानी बरसा', 'સવારથી ઝરમર વરસાદ ચાલુ છે');
// questions in long mixed sentences
add({ intent: 'decision' }, 'hi-IN', 'kal achhi baarish hui hai to kya ab moongfali bo sakta hoon', 'mitti geeli hai, kya buvai shuru kar doon',
  'pichhle hafte se baarish nahi hui, gehun ko pani doon kya', 'jeera bo diya hai, ab sinchai kab karun', 'kal ole gire the, ab fasal kaat lun kya');
add({ intent: 'forecast' }, 'hi-IN', 'mujhe batao kal baarish hogi ya nahi', 'sir aage ke 7 din ka mausam bataiye', 'kya is hafte bhi aisi hi garmi rahegi',
  'mere gaon Chital mein kal baarish hogi kya', 'Amreli mein agle hafte baarish ke chances');
add({ intent: 'past_rain' }, 'hi-IN', 'is mahine kitni baarish hui hai', 'pichhli raat kitna paani gira hoga', 'how much rain did we get last week');
add({ intent: 'event' }, 'hi-IN', 'kal tez hawa se mere khet ke ped gir gaye', 'kapas mein lal makdi aa gayi', 'moongfali mein tikka rog dikh raha hai', 'chuhe fasal kha rahe hain',
  'neelgay fasal kha gayi', 'पत्तियां मुड़ रही हैं');
add({ intent: 'handoff' }, 'hi-IN', 'makdi ke liye kaunsi dawa', 'tikka rog ki dawai batao', 'potash kitna dalu', 'kisan credit card kaise banega', 'beej kahan se lu sasta',
  'mandi mein aaj ka rate');
add({ intent: ['greet', 'prompt'] }, 'hi-IN', 'hello ji', 'namaskar sahab');
add({ intent: 'about' }, 'hi-IN', 'aap kaun ho bhai', 'yeh app kya karta hai', 'tum kya kya bata sakte ho');
add({ intent: 'done' }, 'hi-IN', 'bas bhai', 'theek hai samajh gaya', 'achha ji dhanyavaad', 'nahi ji');
add({ intent: 'no_rain' }, 'hi-IN', 'do hafte se ek boond nahi giri', 'is saal to sookha hi hai', 'varsad j nathi aavto');

export const heldout2 = () => H;
