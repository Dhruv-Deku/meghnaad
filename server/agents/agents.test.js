import { test } from 'node:test';
import assert from 'node:assert/strict';
import { longestDryRun, memberPct } from './physics.js';
import { referee, fuseRain } from './referee.js';
import { nakshatra, currentNakshatra, holikaDahan, weekday } from '../lib/calendar.js';
import { CROPS } from './context.js';

const ctx = (crop, extra = {}) => ({ rules: CROPS[crop], crop, question: 'sow', date: '2015-06-25', mode: 'replay', report: null, ...extra });
const quiet = { sat: { satMm: null }, crowd: { trust: null, medianMm: null, neighbours: 0, verdict: 'no_reports' }, folk: { direction: null } };

test('dry-run counter and ensemble share', () => {
  assert.equal(longestDryRun([0, 0, 5, 0, 0, 0, 1, 0]), 5);   // 1 mm still counts as dry (< 2.5)
  assert.equal(longestDryRun([0, null, 0]), 1);
  const ten = (v) => Array(12).fill(v);
  assert.deepEqual(memberPct({ a: [ten(0), ten(0), ten(9), ten(0)] }, (s) => longestDryRun(s) >= 10), { pct: 75, n: 4 });
});

test('groundnut: wet soil but a forecast dry spell -> wait 4 days', () => {
  const r = referee(ctx('groundnut'), { ...quiet, phy: { soilReady: true, dryRiskPct: 67, decisionRiskPct: 100, soilPct: 100 } });
  assert.deepEqual([r.advice, r.waitDays, r.reason], ['wait', 4, 'dry_spell_risk']);
});

test('groundnut: wet soil and low forecast risk -> sow', () => {
  const r = referee(ctx('groundnut'), { ...quiet, phy: { soilReady: true, dryRiskPct: 67, decisionRiskPct: 0, soilPct: 90 } });
  assert.deepEqual([r.advice, r.reason], ['sow', 'soil_ready_low_risk']);
});

test('history alone never makes a farmer wait: it is read out, the advice is sow', () => {
  const r = referee(ctx('groundnut'), { ...quiet, phy: { soilReady: true, dryRiskPct: 67, decisionRiskPct: null, soilPct: 100 } });
  assert.deepEqual([r.advice, r.reason, r.dryRiskPct, r.decisionRiskPct], ['sow', 'soil_ready_no_forecast', 67, null]);
});

test('groundnut: soil not wet enough -> wait for more rain', () => {
  const r = referee(ctx('groundnut'), { ...quiet, phy: { soilReady: false, dryRiskPct: 20, soilPct: 20 } });
  assert.deepEqual([r.advice, r.reason], ['wait', 'soil_not_ready']);
});

test('groundnut in November is too late; jeera in June is out of season', () => {
  const late = referee(ctx('groundnut', { date: '2026-11-28', mode: 'live' }), { ...quiet, phy: { soilReady: true, dryRiskPct: 10 } });
  assert.equal(late.advice, 'too_late');
  const early = referee(ctx('jeera', { date: '2026-06-20', mode: 'live' }), { ...quiet, phy: { rainChance5: 0, outlook: {} } });
  assert.deepEqual([early.advice, early.reason], ['wait', 'out_of_season']);
  assert.ok(early.waitDays > 100);
});

test('wheat just after its window can still be sown late; after mid-December it is too late', () => {
  const late = referee(ctx('wheat', { date: '2026-12-13', mode: 'live' }), { ...quiet, phy: { outlook: {} } });
  assert.deepEqual([late.advice, late.reason], ['sow', 'late_sowing']);
  const over = referee(ctx('wheat', { date: '2026-12-20', mode: 'live' }), { ...quiet, phy: { outlook: {} } });
  assert.deepEqual([over.advice, over.reason], ['too_late', 'window_closed']);
});

test('jeera: dry week -> sow; rain coming -> wait', () => {
  const live = { date: '2026-11-10', mode: 'live' };
  assert.equal(referee(ctx('jeera', live), { ...quiet, phy: { rainChance5: 0, outlook: { tminC: 15 } } }).advice, 'sow');
  const wet = referee(ctx('jeera', live), { ...quiet, phy: { rainChance5: 70, outlook: { tminC: 15 } } });
  assert.deepEqual([wet.advice, wet.reason], ['wait', 'rain_expected']);
});

test('irrigate, spray and frost questions', () => {
  const live = { date: '2026-12-20', mode: 'live' };
  const ask = (question, phy) => referee(ctx('wheat', { ...live, question }), { ...quiet, phy }).advice;
  assert.equal(ask('irrigate', { rainChance3: 80, soilPct: 10 }), 'skip_irrigation');
  assert.equal(ask('irrigate', { rainChance3: 0, soilPct: 10 }), 'irrigate');
  assert.equal(ask('spray', { rainChance3: 60, outlook: { windMaxKmh: 5 } }), 'dont_spray');
  assert.equal(ask('spray', { rainChance3: 0, outlook: { windMaxKmh: 8 } }), 'spray');
  assert.equal(ask('frost', { outlook: { tminC: 3 } }), 'protect_frost');
  assert.equal(ask('frost', { outlook: { tminC: 12 } }), 'no_frost');
});

test('couplet only when the folk sign points the same way as the science', () => {
  const folk = { direction: 'dry', saying: { text: 'x', roman: 'y', meaning: 'z', poet: 'Ghagh' } };
  const agree = referee(ctx('groundnut'), { ...quiet, folk, phy: { soilReady: true, dryRiskPct: 70, decisionRiskPct: 100 } });
  assert.equal(agree.couplet.poet, 'Ghagh');
  const disagree = referee(ctx('groundnut'), { ...quiet, folk: { ...folk, direction: 'wet' }, phy: { soilReady: true, dryRiskPct: 70, decisionRiskPct: 100 } });
  assert.equal(disagree.couplet, null);
});

test('rain fusion ignores a rejected farmer report', () => {
  assert.equal(fuseRain({ rainMm: 200 }, { trust: 0.05, medianMm: 20, neighbours: 6 }, { satMm: 20 }), 20);
  assert.equal(fuseRain({ rainMm: 120 }, { trust: 0.8, medianMm: 156, neighbours: 9 }, { satMm: 127 }), 135.4);
});

test('folk calendar: nakshatras, Holika Dahan, weekdays', () => {
  assert.deepEqual(nakshatra('Ardra', 2015), { start: '2015-06-22', end: '2015-07-05' });
  assert.equal(currentNakshatra('2015-06-25'), 'Ardra');
  assert.equal(holikaDahan(2015), '2015-03-05');
  assert.equal(weekday('2026-11-27'), 5);          // a Friday
});

test('replay from 2024 uses the forecasts archived that day (offline cache)', async () => {
  process.env.MEGHNAAD_OFFLINE = '1';
  const { archivedForecast } = await import('../lib/live.js');
  const f = await archivedForecast(21.74, 71.23, '2025-05-22');
  assert.equal(f.live, false);
  assert.deepEqual(Object.keys(f.models).sort(), ['ecmwf_ifs025', 'gfs_seamless']);
  assert.equal(f.models.ecmwf_ifs025.length, 7);
  assert.equal(await archivedForecast(21.74, 71.23, '2015-06-25'), null);   // too old: no archive
  delete process.env.MEGHNAAD_OFFLINE;
});

test('scoreboard scores sayings only when their sign appeared, against a base rate', async () => {
  const { scoreboard } = await import('../lib/scoreboard.js');
  const s = scoreboard();
  const fri = s.rows.find((r) => r.id === 'friday-clouds');
  assert.equal(fri.status, 'scored');
  assert.ok(fri.timesSignAppeared > 50);
  assert.ok(fri.baseRatePct > 0 && fri.baseRatePct < 100);
  assert.equal(s.rows.find((r) => r.id === 'chitra').status, 'not_testable');
});

test('village search spans states and ranks exact names first', async () => {
  const { searchVillages, statesAvailable } = await import('../lib/villages-india.js');
  assert.ok(statesAvailable().total > 200000);
  const [first] = searchVillages('Chital');
  assert.deepEqual([first.name, first.district, first.state], ['Chital', 'Amreli', 'gj']);
  assert.ok(searchVillages('Malpura').some((v) => v.state === 'rj'));
  assert.deepEqual(searchVillages('ab'), []);                // too short to search
});

test('village search results carry land facts for every state', async () => {
  const { searchVillages } = await import('../lib/villages-india.js');
  const chital = searchVillages('Chital')[0];
  assert.equal(chital.land.croplandPct, 94);
  const anyBihar = searchVillages('Malpura', { state: 'br' })[0];
  assert.ok(anyBihar.land && anyBihar.land.elevM > 0);
});

test('every village gets its own soil, and search works in Indian scripts nationwide', async () => {
  const { soilNear } = await import('../lib/soil.js');
  const chital = soilNear(21.7402, 71.2268);
  assert.deepEqual([chital.village, chital.texture, chital.awcMm], ['Chital', 'clay loam', 39]);
  const nashik = soilNear(20.0, 73.79);
  assert.equal(nashik.texture, 'clay');                                // black cotton soil country
  const { searchAll } = await import('../lib/villages-india.js');
  assert.equal(searchAll('ಗುಂಡ್ಲುಪೇಟೆ')[0].name, 'Gundlupet');          // Kannada script
  assert.equal(searchAll('Madurai')[0].state, 'Tamil Nadu');           // a state DataMeet doesn't cover
});

test('lightning climate for any point and every district', async () => {
  const { lightningAt } = await import('../lib/lightning.js');
  const chital = lightningAt(21.7402, 71.2268);
  assert.ok(chital.flashesPerKm2Year > 0 && chital.flashesPerKm2Year < 20);
  assert.ok(chital.vsIndia < 1);                                       // Saurashtra is below India's median
  assert.equal(lightningAt(60, 10), null);                             // outside India
});

test('satellite soil moisture: measured topsoil for a district and date, no hindsight', async () => {
  const { soilMoistureAt } = await import('../lib/soilmoisture.js');
  const d = soilMoistureAt('Amreli', '2015-06-25');
  assert.ok(d.sm > 0.3);                                          // soaked after the flood rain
  assert.ok(soilMoistureAt('Amreli', '2015-07-10').sm < d.sm);     // and drier two weeks into the dry spell
  assert.equal(soilMoistureAt('Amreli', '2015-12-01'), null);      // outside the sowing seasons we hold
});

test('GRACE water storage: rising in Saurashtra, falling in the Punjab-Haryana belt', async () => {
  const { cache } = await import('../lib/data.js');
  const g = cache('grace-districts.json').districts;
  assert.ok(g.Amreli.trendCmPerYear > 0);
  assert.ok(g.Kurukshetra.trendCmPerYear < -2);
  assert.ok(Object.values(g).every((d) => Math.abs(d.trendCmPerYear) < 50));      // no ocean fill values
});

test('soil moisture percentile uses only earlier years', async () => {
  const { soilMoisturePercentile } = await import('../lib/soilmoisture.js');
  const p = soilMoisturePercentile('Amreli', '2015-06-25');
  assert.equal(p.years, 15);                                       // 2000-2014 only
  assert.ok(p.percentile >= 0 && p.percentile <= 100);
  assert.equal(soilMoisturePercentile('Amreli', '2000-06-25'), null); // no earlier years to compare with
});

test('IMERG: district satellite rain for replay days and the satellite-vs-gauge gap', async () => {
  const { imergAt } = await import('../lib/imerg.js');
  assert.ok(imergAt('Amreli', '2015-06-24') > 50);              // the June 2015 storm, in UTC days
  const { cache } = await import('../lib/data.js');
  const v = cache('imerg-vs-imd.json');
  assert.ok(v.shareOver25Pct > 0 && v.shareOver25Pct < 100);
});

test('rain before the usual monsoon start: wait until then (no hindsight: only earlier years)', async () => {
  const { usualOnset } = await import('./physics.js');
  assert.equal(usualOnset('Amreli', 2015), '2015-06-16');          // median of 1985-2014
  const r = referee(ctx('groundnut', { date: '2015-06-12' }), { ...quiet, phy: { soilReady: true, usualOnset: '2015-06-16', decisionRiskPct: 0 } });
  assert.deepEqual([r.advice, r.waitDays, r.reason], ['wait', 4, 'before_usual_onset']);
});
