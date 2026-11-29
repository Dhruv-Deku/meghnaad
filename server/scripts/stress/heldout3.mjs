// Fourth set, written fresh after the third was used. Scored before any fix (the honest number), then used.
const H = [];
const add = (intent, ...texts) => texts.forEach((text) => H.push({ text, intent: [].concat(intent) }));

add('rain_report',
  'bhai yahan to subah 4 baje se lagatar baras raha hai', 'kal jo baarish hui usse kuch fayda nahi hua bas boondabaandi thi', 'kal dopahar mein ek dum tez bauchhar aayi',
  'hamare yahan 3 inch paani padа', 'barsaat ne to khet dubo diye', 'kal sanjhe mehulo khub varsyo', 'aakhi raat varsad padyo khetar ma pani j pani',
  'it rained cats and dogs last night', 'about 30 mm of rain fell this morning', 'drizzle since 2 hours',
  'रात से लगातार बारिश हो रही है', 'कल शाम को 2 घंटे तक बहुत तेज़ बारिश हुई', 'आज सुबह थोड़ी सी बूंदाबांदी हुई',
  'ગઈ રાત્રે ત્રણ કલાક ધોધમાર વરસાદ', 'સવારે થોડો ઝરમર વરસાદ આવ્યો');
add('decision',
  'mitti mein nami aa gayi hai kya ab buvai kar du', 'bhai moongfali ki bijai ka sahi waqt aa gaya kya', 'kal paani dena theek rahega gehun ko',
  'jeera bo du ya ek hafta ruk jau', 'pani chhodna hai kya khet mein aaj', 'katai ka time ho gaya kya gehun ki', 'thand mein jeera ko kaise bachau pale se',
  'should i wait before sowing', 'is today good for irrigation', 'क्या अभी मूंगफली बोने का सही समय है', 'गेहूं में पानी कब लगाऊं', 'जीरा को पाले से कैसे बचाएं',
  'મગફળી હમણાં વાવું કે રાહ જોઉં?', 'ઘઉંમાં ક્યારે પિયત આપવું?', 'જીરું વાવવાનો સમય થયો?');
add('forecast',
  'agle do din mausam kaisa rahega', 'kal subah baarish to nahi aayegi na', 'aaj raat ko badal barsenge kya', 'hafte bhar ka mausam bata do',
  'kya kal tez hawa chalegi khet mein', 'kal paara kitna rahega', 'is baar barsaat jaldi aayegi kya', 'mausam vibhag kya keh raha hai kal ke liye',
  'is it going to rain in the next few days', 'how windy will it be tomorrow', 'अगले दो दिन मौसम कैसा रहेगा', 'आज रात बारिश के आसार हैं क्या',
  'આવતા બે દિવસ હવામાન કેવું રહેશે?', 'આજે રાત્રે વરસાદ આવશે?', 'કાલે પવન વધારે રહેશે?');
add('past_rain', 'kal raat kitni baarish record hui', 'pichhle 7 din mein kitna paani gira', 'is monsoon mein ab tak kitni baarish hui', 'how much rain fell last night',
  'गए हफ्ते कितनी बारिश हुई', 'આ ચોમાસામાં અત્યાર સુધી કેટલો વરસાદ પડ્યો?');
add('no_rain', 'mahine bhar se ek boond nahi giri', 'barsaat ka naam nahi hai', 'abhi tak varsad nathi aavyo', 'still no rain here', 'अभी तक एक बूंद नहीं गिरी', 'હજુ સુધી વરસાદ નથી પડ્યો');
add('event', 'kal raat oley padne se chane ki fasal barbaad', 'tez hawa mein kele ke ped gir gaye', 'mungfali mein safed lat lag gayi', 'kapas ke patte lal ho gaye',
  'jangli suar fasal kha gaye', 'khet ke paas bijli giri do bakri mar gayi', 'hailstones damaged my wheat', 'कपास में गुलाबी सुंडी लग गई', 'ખેતરમાં ઉંદર બહુ થઈ ગયા છે');
add('handoff', 'gulabi sundi ki kaunsi dawa achhi hai', 'DAP aur urea kitna dalna hai', 'aaj mandi mein jeera ka kya bhav hai', 'fasal bima ki last date kya hai',
  'kisan samman nidhi ka paisa nahi aaya', 'which medicine for pink bollworm', 'मूंगफली का भाव क्या चल रहा है', 'જીરુંનો ભાવ શું છે?');
add(['about', 'greet'], 'aap ho kaun', 'kaise kaam karte ho aap', 'हेलो कौन', 'what do you do');
add(['done', 'prompt'], 'thik hai ji', 'samajh gaya bhai', 'chalo phir baad mein baat karte', 'ok bye', 'ठीक है धन्यवाद', 'સારું, આવજો');
add(['off_topic', 'unknown'], 'aaj kaun sa din hai', 'mere phone mein network nahi hai', 'IPL kaun jeetega', 'mujhe gaana sunao', 'ghar ka kiraya kitna hai');

export const heldout3 = () => H;
