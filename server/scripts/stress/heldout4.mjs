// Fifth set, fresh: Gujarati (script and Roman) and Indian English farmers. Scored before any fix.
const H = [];
const add = (intent, ...texts) => texts.forEach((text) => H.push({ text, intent: [].concat(intent) }));
add('rain_report', 'ગઈકાલે સાંજે ખૂબ વરસાદ પડ્યો', 'અમારે ત્યાં બે કલાક મેઘો વરસ્યો', 'ખેતર પાણીથી ભરાઈ ગયું', 'રાત્રે એક ઇંચ વરસાદ થયો',
  'aaje bapore jordar varsad aavyo', 'kale sanje be kalak varsad', 'khetar ma goothan sudhi pani', 'amare tya saro varsad thayo',
  'we received good rain yesterday evening', 'there was a heavy downpour for an hour', 'it has been drizzling since morning', 'about 2 inches of rain last night');
add('decision', 'મગફળી ક્યારે વાવવી?', 'હવે પિયત આપું કે નહીં?', 'જીરામાં દવા છાંટવી કે નહીં?', 'ઘઉં કાપવાનો સમય થયો?',
  'magfali vavva nu saru time che?', 'ghau ma pani kyare aapvu', 'jiru ni vavni kari dau?', 'is this the right time to sow cumin', 'should i irrigate today or wait',
  'when is the best time to harvest wheat', 'can i spray insecticide tomorrow morning');
add('forecast', 'કાલે વરસાદ પડશે કે નહીં?', 'આ અઠવાડિયે હવામાન કેવું રહેશે?', 'આજે રાત્રે ઠંડી પડશે?', 'કાલે પવન કેટલો રહેશે?',
  'kale varsad avse ke nai', 'aa athvadiye hawaman kevu rehse', 'aaje ratre thandi padse?', 'what is the weather forecast for tomorrow', 'will it be cloudy tomorrow',
  'is heavy rain expected this week', 'when will the monsoon arrive in gujarat');
add('past_rain', 'ગઈકાલે કેટલો વરસાદ થયો?', 'આ ચોમાસે કુલ કેટલો વરસાદ પડ્યો?', 'how much rain did we get yesterday', 'total rainfall this monsoon?');
add('no_rain', 'હજુ સુધી વરસાદ જ નથી આવ્યો', 'varsad j nathi padyo haju', 'we have not had any rain', 'no rain for two weeks');
add('event', 'ખેતરમાં કરા પડ્યા અને પાક બગડ્યો', 'કપાસમાં ગુલાબી ઈયળ આવી', 'વાવાઝોડાથી પાક ઢળી ગયો', 'પાન પીળા પડી ગયા છે',
  'kapas ma jivat padi', 'pak sukai gayo', 'hailstorm destroyed my crop', 'whitefly attack on cotton', 'my groundnut leaves have black spots');
add('handoff', 'કઈ દવા છાંટવી?', 'ખાતર કેટલું નાખવું?', 'મગફળીનો ભાવ શું છે?', 'પાક વીમો કેવી રીતે લેવો?', 'which fertiliser should i use', 'what is the mandi price of groundnut', 'how to claim crop insurance');
add(['greet', 'about'], 'કેમ છો?', 'નમસ્તે', 'good morning', 'who is this');
add(['done', 'prompt'], 'સારું, આભાર', 'બરાબર', 'thank you', 'okay bye', 'aavjo');
add('disagree', 'આ ખોટું છે', 'aa khotu che', 'your forecast is wrong', 'that is not correct');
export const heldout4 = () => H;
