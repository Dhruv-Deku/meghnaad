// Seventh set, fresh: the edges of MEGHNAAD's scope (borewell, power for the pump, seed rate, sowing depth,
// livestock, schemes) next to ordinary questions. Out-of-scope must go to a helpline or "not my area", never advice.
const H = [];
const add = (intent, ...texts) => texts.forEach((text) => H.push({ text, intent: [].concat(intent) }));
add(['handoff', 'unknown', 'off_topic'], 'borewell mein paani kam ho gaya', 'motor ke liye light kab aayegi', 'beej kitna daalna hai ek bigha mein', 'kitni gehrai par bona chahiye',
  'bhains bimar hai kya karun', 'drip irrigation par subsidy milegi kya', 'solar pump ka form kahan bharun', 'kisan card ka paisa nahi mila', 'mitti ki jaanch kahan hoti hai',
  'gaay ko kya khilaun', 'ghar ke liye loan chahiye', 'bijli ka bill kaise bharun', 'tractor kiraye par chahiye');
add('rain_report', 'abhi 10 minute pehle zordar barsaat hui', 'raat 2 baje se subah tak pani giraa', 'yahan ek ghante se lagatar baarish ho rahi hai', 'barish hui par kam hui',
  'kal shaam halki si baarish aur hawa chali');
add('decision', 'kal baarish hui to aaj moongfali bo du?', 'paani dene ka sahi time kya hai gehun mein', 'aaj spray karna theek rahega ya kal', 'jeera ko paani kitne din baad dena hai',
  'sinchai roku ya chalu rakhu', 'abhi moongfali nikal du ya ruku');
add('forecast', 'agle hafte barish hogi to batana', 'kal bijli kadkegi kya', 'aaj aandhi ka khatra hai kya', 'kal garmi se fasal ko nuksaan hoga kya', 'parso mausam kaisa rahega bhai');
add('event', 'tez dhoop se paudhe jal gaye', 'pani bharne se jad sad gayi', 'kal aandhi mein chhappar ud gaya aur fasal bhi giri', 'keede patte kha rahe hain', 'neel gaay ka jhund aaya tha khet mein');
add(['past_rain'], 'kal raat kitne mm baarish hui', 'is hafte total kitni barsaat hui');
add(['no_rain'], 'baarish ka intezaar kar rahe hain abhi tak nahi aayi', 'aasmaan saaf hai baarish nahi');
export const heldout6 = () => H;
