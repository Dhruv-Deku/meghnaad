// Turns the Referee's decision into one short spoken answer (Hindi or English).
// Template sentences only; the optional LLM rewrite (B3) may rephrase but never changes numbers.
const HN = ['shunya', 'ek', 'do', 'teen', 'chaar', 'paanch', 'chhe', 'saat', 'aath', 'nau', 'das'];
const hn = (n) => HN[n] ?? String(n);
const MONTH = { '01': 'January', '02': 'February', '03': 'March', '04': 'April', '05': 'May', '06': 'June', '07': 'July', '08': 'August', '09': 'September', '10': 'October', '11': 'November', '12': 'December' };

export function speak(ctx, ref, phy) {
  const en = ctx.lang.startsWith('en');
  const n = ctx.farmer.name;
  const crop = ctx.rules.names[en ? 'en' : 'hi'];
  const risk = phy.decisionRiskPct, hist = phy.dryRiskPct, rc = phy.rainChance3, w = ref.waitDays, t = phy.outlook?.tminC;
  const fromArchive = phy.decisionBasis === 'forecast_that_day';
  const onset = phy.usualOnset ? `${Number(phy.usualOnset.slice(8))} ${MONTH[phy.usualOnset.slice(5, 7)]}` : '';
  const allRuns = risk >= 100;
  const min = ctx.rules.minCumulativeRainMm;
  const month = MONTH[ctx.rules.sowWindow.from.slice(0, 2)];

  const HI = {
    out_of_season: `${n} bhai, abhi ${crop} bone ka samay nahi hai. Iska mausam ${month} mein shuru hota hai.`,
    window_closed: `${n} bhai, ${crop} bone ka sahi samay nikal gaya hai. Koi aur fasal ke liye KVK se salah lijiye.`,
    late_sowing: `${n} bhai, ${crop} bone ka sabse achha samay nikal gaya, par pichhli bowai abhi bhi ho sakti hai. Pichhli bowai wali kism lijiye, upaj thodi kam aayegi. Kism ke liye KVK se poochiye.`,
    soil_not_ready: `${n} bhai, mitti mein abhi nami kam hai. Do hafte mein sirf ${phy.rain14} mm baarish hui, kam se kam ${min} mm chahiye. Teen din ruko, main phir check karunga.`,
    dry_spell_risk: fromArchive
      ? `${n} bhai, mitti mein nami hai, par us din ${allRuns ? 'dono mausam forecast' : 'ek mausam forecast'} agle saat din sookha dikha ${allRuns ? 'rahe the' : 'raha tha'}. ${cap(hn(w))} din ruko, main khud call karunga.`
      : `${n} bhai, mitti mein nami hai, par agle do hafte mein ${risk} pratishat sookhe ka khatra hai. ${cap(hn(w))} din ruko, main khud call karunga.`,
    soil_ready_low_risk: `${n} bhai, mitti mein achhi nami hai aur aage sookhe ka khatra kam hai. ${cap(crop)} bo do.`,
    before_usual_onset: `${n} bhai, mitti mein nami hai, par yahan monsoon aam taur par ${onset} ke aas-paas jamta hai. Usse pehle ki baarish ke baad aksar lamba sookha padta hai. ${cap(hn(w))} din ruko.`,
    soil_ready_no_forecast: `${n} bhai, mitti mein achhi nami hai, ${crop} bo sakte ho. Par dhyan rahe: pichhle tees saal mein ${hist} pratishat baar pehli baarish ke baad das din sookha pada. Is din ka forecast hamare paas nahi hai.`,
    too_warm_for_early_sowing: `${n} bhai, abhi raatein garam hain. ${cap(hn(w))} din baad ${crop} bona behtar rahega.`,
    rain_expected: ref.advice === 'wait' && ctx.question === 'sow'
      ? `${n} bhai, agle kuch din mein baarish ho sakti hai. ${cap(crop)} abhi mat bo, baarish ke baad bona.`
      : ref.advice === 'harvest_now' ? `${n} bhai, teen din mein baarish aa sakti hai. Fasal taiyaar ho to jaldi kaat lo.`
      : `${n} bhai, teen din mein baarish ki ${rc} pratishat sambhavna hai. Abhi sinchai mat karo.`,
    good_sowing_weather: `${n} bhai, mausam saaf hai, agle paanch din baarish nahi dikh rahi. ${cap(crop)} bo do.${ctx.crop === 'jeera' ? ' Paani halka dena, zyada paani se jeere mein rog lagta hai.' : ''}`,
    soil_drying: `${n} bhai, mitti sookh rahi hai aur baarish nahi aa rahi. Aaj sinchai kar do.`,
    soil_has_water: `${n} bhai, mitti mein abhi paani hai. Sinchai ki zaroorat nahi.`,
    rain_would_wash_off: `${n} bhai, baarish dawa dho degi. Abhi chhidkav mat karo.`,
    too_windy: `${n} bhai, hawa tez hai, dawa ud jayegi. Abhi chhidkav mat karo.`,
    calm_dry_weather: `${n} bhai, teen din baarish nahi hai. Subah jaldi chhidkav karo, jab hawa shaant ho.`,
    frost_risk: `${n} bhai, raat ko taapmaan ${t} degree tak gir sakta hai, pala pad sakta hai. Shaam ko halki sinchai kar do.`,
    nights_warm_enough: `${n} bhai, raatein abhi garam hain, pale ka khatra nahi.`,
    no_rain_threat: `${n} bhai, agle teen din baarish ka khatra nahi. Fasal taiyaar ho to kataai mein jaldi ki zaroorat nahi.`,
  };
  const EN = {
    out_of_season: `${n}, it is not ${crop} sowing time yet. The season starts in ${month}.`,
    window_closed: `${n}, the sowing window for ${crop} has passed. Ask your KVK about another crop.`,
    late_sowing: `${n}, the best time to sow ${crop} has passed, but late sowing still works until mid-December. Choose a late-sown variety and expect a somewhat lower yield; ask your KVK which variety.`,
    soil_not_ready: `${n}, the soil is still too dry: only ${phy.rain14} mm in two weeks, and ${crop} needs at least ${min} mm. Wait three days and I will check again.`,
    dry_spell_risk: fromArchive
      ? `${n}, the soil is moist, but ${allRuns ? 'both forecasts' : 'one of the two forecasts'} made that day showed a dry week ahead. Wait ${w} days, I will call you.`
      : `${n}, the soil is moist, but there is a ${risk} percent chance of a dry spell in the next two weeks. Wait ${w} days, I will call you.`,
    soil_ready_low_risk: `${n}, the soil is moist and the dry-spell risk is low. You can sow ${crop}.`,
    before_usual_onset: `${n}, the soil is moist, but the monsoon here usually sets in around ${onset}. Rain before that is often followed by a long dry gap. Wait ${w} days.`,
    soil_ready_no_forecast: `${n}, the soil is moist, you can sow ${crop}. But in ${hist} percent of the last thirty years, ten dry days followed the first rain. I have no forecast for this day.`,
    too_warm_for_early_sowing: `${n}, nights are still warm. Sow ${crop} in about ${w} days.`,
    rain_expected: ref.advice === 'wait' && ctx.question === 'sow' ? `${n}, rain is likely in the next few days. Sow ${crop} after it.`
      : ref.advice === 'harvest_now' ? `${n}, rain may come within three days. Harvest now if the crop is ready.`
      : `${n}, there is a ${rc} percent chance of rain in three days. Skip irrigation for now.`,
    good_sowing_weather: `${n}, the weather is clear with no rain in the next five days. You can sow ${crop}.${ctx.crop === 'jeera' ? ' Irrigate lightly; too much water brings blight.' : ''}`,
    soil_drying: `${n}, the soil is drying and no rain is coming. Irrigate today.`,
    soil_has_water: `${n}, the soil still has water. No irrigation needed.`,
    rain_would_wash_off: `${n}, rain would wash the spray off. Do not spray now.`,
    too_windy: `${n}, it is too windy to spray. Wait.`,
    calm_dry_weather: `${n}, no rain for three days. Spray early in the morning while the air is calm.`,
    frost_risk: `${n}, the night may drop to ${t} degrees, frost is possible. Give a light irrigation in the evening.`,
    nights_warm_enough: `${n}, nights are warm enough, no frost risk.`,
    no_rain_threat: `${n}, no rain in the next three days. If the crop is ready, there is no rush.`,
  };
  let text = (en ? EN : HI)[ref.reason] ?? (en ? `${n}, I could not decide. Please ask your KVK.` : `${n} bhai, abhi pakka nahi keh sakta. KVK se salah lijiye.`);
  if (ref.warnings.includes('blight_weather')) text += en ? ' Humid weather: watch cumin for blight and ask your KVK about a spray.' : ' Nami zyada hai, jeere mein jhulsa rog ka khatra hai. KVK se dawa ki salah lo.';
  if (ref.couplet?.roman) text += en ? ` As ${ref.couplet.poet} said: "${ref.couplet.roman}"` : ` ${ref.couplet.poet} bhi kehte hain: "${ref.couplet.roman}"`;
  return { text, lang: en ? 'en-IN' : 'hi-IN' };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
