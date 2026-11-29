// The Megh Sabha: four agents gather evidence in parallel, the Referee decides, and
// MEGHNAAD speaks. Response shape follows docs/TEAM-GUIDE.md section 9.
import { buildContext, era5 } from './context.js';
import { haversineKm } from '../lib/data.js';
import { forecast } from '../lib/live.js';
import { satelliteAgent } from './satellite.js';
import { physicsAgent } from './physics.js';
import { crowdAgent } from './crowd.js';
import { folkAgent } from './folk.js';
import { referee } from './referee.js';
import { speak } from './speech.js';
import { speaksNatively, canTranslate, fromEnglish } from '../lib/lang.js';

const card = ({ name, verdict, line, numbers }) => ({ name, verdict, line, numbers });

/** One day from the forecast response (which also carries the past 7 days). */
function forecastDay(fc, d) {
  const i = fc?.daily.time.indexOf(d) ?? -1;
  if (i < 0) return null;
  const x = fc.daily;
  return { rain: x.precipitation_sum[i], tmax: x.temperature_2m_max[i], tmin: x.temperature_2m_min[i],
    et0: x.et0_fao_evapotranspiration[i], cloud: x.cloud_cover_mean?.[i], wdir: x.wind_direction_10m_dominant?.[i] };
}

/** The advice in the farmer's language: Hindi or English templates, any other Sarvam language via English. */
async function spoken(ctx, ref, phy) {
  if (speaksNatively(ctx.lang) || !canTranslate(ctx.lang)) return speak(ctx, ref, phy);
  const en = speak({ ...ctx, lang: 'en-IN' }, ref, phy);
  return { text: await fromEnglish(en.text, ctx.lang), lang: ctx.lang, english: en.text };
}

export async function runSabha(input) {
  const started = Date.now();
  const ctx = buildContext(input);
  ctx.fc = ctx.mode === 'live' ? await forecast(ctx.place.lat, ctx.place.lon) : null;
  // ERA5 is cached for the Amreli point only: use it near there, and the live forecast's past days elsewhere.
  const nearAmreli = haversineKm(ctx.place.lat, ctx.place.lon, 21.6, 71.22) <= 40;
  ctx.rainSource = nearAmreli ? null : 'Open-Meteo past days (model analysis)';
  ctx.day = (d) => (nearAmreli ? era5(d) : null) ?? forecastDay(ctx.fc, d);
  const [sat, phy] = await Promise.all([satelliteAgent(ctx), physicsAgent(ctx)]);
  const crowd = crowdAgent(ctx);
  const folk = folkAgent(ctx);
  const ref = referee(ctx, { sat, phy, crowd, folk });

  return {
    scenario: { date: ctx.date, mode: ctx.mode, village: ctx.place.village, crop: ctx.crop, question: ctx.question, reportId: ctx.report?.id ?? null },
    agents: [sat, phy, crowd, folk].map(card),
    referee: ref,
    speech: await spoken(ctx, ref, phy),
    folk: folk.saying ? { ...folk.saying, verdict: folk.verdict, agreesWithScience: ref.folkAgrees } : null,
    ms: Date.now() - started,
  };
}
