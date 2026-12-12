// Referee: weighs the four agents, applies the crop's sourced rules, and returns one
// decision with the reason and the agent that drove it. All numbers come from the agents.
import { daysBetween } from '../lib/calendar.js';

const GO = ['sow', 'irrigate', 'spray', 'harvest_now', 'protect_frost'];

/** Best estimate of today's rain: farmer (weighted by trust), neighbours, satellite. */
export function fuseRain(report, crowd, sat) {
  const parts = [];
  if (report?.rainMm != null && (crowd.trust ?? 0.6) >= 0.35) parts.push([report.rainMm, crowd.trust ?? 0.6]);
  if (crowd.medianMm != null && crowd.neighbours >= 3) parts.push([crowd.medianMm, 0.8]);
  if (sat.satMm != null) parts.push([sat.satMm, 0.5]);
  if (!parts.length) return null;
  const w = parts.reduce((a, [, k]) => a + k, 0);
  return Math.round((parts.reduce((a, [v, k]) => a + v * k, 0) / w) * 10) / 10;
}

function inWindow(date, win) {
  const md = date.slice(5);
  return md >= win.from && md <= win.to;
}

function daysUntil(date, md) {
  const y = Number(date.slice(0, 4));
  let target = `${y}-${md}`;
  if (target <= date) target = `${y + 1}-${md}`;
  return daysBetween(date, target);
}

export function referee(ctx, { sat, phy, crowd, folk }) {
  const { rules, question, date, mode, report } = ctx;
  const fusedRainMm = fuseRain(report, crowd, sat);
  let advice, waitDays = 0, reason, driver;

  const sowing = () => {
    const win = rules.sowWindow;
    if (!inWindow(date, win)) {
      const before = date.slice(5) < win.from;
      if (before) return ['wait', daysUntil(date, win.from), 'out_of_season', 'Crop calendar'];
      // Just past the best window, some crops can still go in late (wheat: a late-sown variety, lower yield).
      if (rules.lateWindow && date.slice(5) <= rules.lateWindow.to) return ['sow', 0, 'late_sowing', 'Crop calendar'];
      return ['too_late', 0, 'window_closed', 'Crop calendar'];
    }
    if (rules.rainfed) {
      if (!phy.soilReady) return ['wait', 3, 'soil_not_ready', 'Physics'];
      // Rain before the usual monsoon start is often followed by a long dry gap (backtest-soil.py).
      if (phy.usualOnset && date < phy.usualOnset) return ['wait', daysBetween(date, phy.usualOnset), 'before_usual_onset', 'Physics'];
      // Only a forecast can time sowing. A replay date with no archived forecast gets the history
      // risk read out, not a wait: as a wait rule it kept most farmers in dry districts from ever
      // sowing (server/scripts/backtest.py).
      if (phy.decisionRiskPct != null && phy.decisionRiskPct >= rules.maxDryRiskPct) return ['wait', 4, 'dry_spell_risk', 'Physics'];
      if (phy.decisionRiskPct == null && phy.dryRiskPct != null) return ['sow', 0, 'soil_ready_no_forecast', 'Physics'];
      return ['sow', 0, 'soil_ready_low_risk', 'Physics'];
    }
    // Irrigated rabi crops: temperature window and rain right after sowing.
    if (rules.earlySowing && date.slice(5) <= rules.earlySowing.until && phy.outlook?.tminC > rules.earlySowing.tminMax) {
      return ['wait', Math.max(1, daysBetween(date, `${date.slice(0, 4)}-${rules.sowWindow.best}`)), 'too_warm_for_early_sowing', 'Physics'];
    }
    if (rules.maxRainChancePctForSowing != null && phy.rainChance5 != null && phy.rainChance5 >= rules.maxRainChancePctForSowing) {
      return ['wait', 5, 'rain_expected', 'Physics'];
    }
    return ['sow', 0, 'good_sowing_weather', 'Physics'];
  };

  if (question === 'sow' || mode === 'replay') {
    [advice, waitDays, reason, driver] = sowing();
  } else if (question === 'irrigate') {
    if (phy.rainChance3 >= 60) [advice, reason] = ['skip_irrigation', 'rain_expected'];
    else if (phy.soilPct < 50) [advice, reason] = ['irrigate', 'soil_drying'];
    else [advice, reason] = ['skip_irrigation', 'soil_has_water'];
    driver = 'Physics';
  } else if (question === 'spray') {
    if (phy.rainChance3 >= 40) [advice, reason] = ['dont_spray', 'rain_would_wash_off'];
    else if (phy.outlook?.windMaxKmh >= 25) [advice, reason] = ['dont_spray', 'too_windy'];
    else [advice, reason] = ['spray', 'calm_dry_weather'];
    driver = 'Physics';
  } else if (question === 'frost') {
    const t = phy.outlook?.tminC;
    [advice, reason] = t != null && t <= (rules.frostTminC ?? 4) ? ['protect_frost', 'frost_risk'] : ['no_frost', 'nights_warm_enough'];
    driver = 'Physics';
  } else if (question === 'harvest') {
    [advice, reason] = phy.rainChance3 >= 50 ? ['harvest_now', 'rain_expected'] : ['wait', 'no_rain_threat'];
    driver = 'Physics';
  }

  // A matching folk saying is recited when it points the same way as the science.
  const sciDirection = (phy.rainChance3 ?? 0) >= 50 ? 'wet' : rules.rainfed && phy.decisionRiskPct >= 50 ? 'dry' : null;
  const folkAgrees = folk.direction && sciDirection ? folk.direction === sciDirection : null;
  const couplet = folkAgrees && folk.saying?.text ? { text: folk.saying.text, roman: folk.saying.roman, meaning: folk.saying.meaning, poet: folk.saying.poet } : null;

  const blight = rules.blight && phy.outlook && phy.outlook.rhMaxPct >= rules.blight.rhMorningMin
    && phy.outlook.tminC >= rules.blight.tminMin && phy.outlook.tminC <= rules.blight.tminMax;

  return {
    advice, waitDays, dryRiskPct: rules.rainfed ? phy.dryRiskPct : null, couplet,
    dryRisk14Pct: rules.rainfed ? phy.dryRisk14Pct ?? null : null, forecastThen: phy.forecastThen ?? null,
    decisionRiskPct: rules.rainfed ? phy.decisionRiskPct ?? null : null, decisionBasis: rules.rainfed ? phy.decisionBasis ?? null : null,
    usualOnset: rules.rainfed ? phy.usualOnset ?? null : null,
    reason, drivenBy: driver, go: GO.includes(advice), fusedRainMm, folkAgrees,
    warnings: [crowd.verdict === 'rejected' ? 'report_rejected' : null, blight ? 'blight_weather' : null].filter(Boolean),
    rules: rules.rules.map((r) => ({ rule: r.rule, source: r.source, url: r.url })),
  };
}
